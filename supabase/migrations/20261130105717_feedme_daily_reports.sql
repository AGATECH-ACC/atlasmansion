-- Source documents attach to a single outlet/date sale; they are not revenue rows.
create table atlas.feedme_sales_reports (
 id uuid primary key default gen_random_uuid(),
 feedme_daily_sale_id uuid not null references atlas.feedme_daily_sales(id) on delete cascade,
 report_kind text not null check(report_kind in ('daily','product')),
 import_batch_id uuid not null references atlas.import_batches(id),
 file_name text not null,
 file_sha256 text check(file_sha256 ~ '^[0-9a-f]{64}$'),
 merchant text not null,
 business_date date not null,
 total_sales numeric(14,2) not null,
 report_data jsonb not null,
 uploaded_by uuid references atlas.profiles(id),
 created_at timestamptz not null default now(),
 unique(feedme_daily_sale_id, report_kind)
);
create index feedme_sales_reports_batch_idx on atlas.feedme_sales_reports(import_batch_id);
create index feedme_sales_reports_uploader_idx on atlas.feedme_sales_reports(uploaded_by);
alter table atlas.feedme_sales_reports enable row level security;
revoke all on atlas.feedme_sales_reports from anon, authenticated;
grant select, insert on atlas.feedme_sales_reports to authenticated;
create policy feedme_reports_read on atlas.feedme_sales_reports for select to authenticated using (
 exists(select 1 from atlas.profiles p where p.id=(select auth.uid()) and p.active)
);
create policy feedme_reports_insert on atlas.feedme_sales_reports for insert to authenticated with check (
 uploaded_by=(select auth.uid()) and exists(select 1 from atlas.profiles p where p.id=(select auth.uid()) and p.active and p.role in ('owner','manager','staff','accountant'))
);
-- Preserve original product provenance. Do not label its placeholder cash as verified.
insert into atlas.feedme_sales_reports(feedme_daily_sale_id,report_kind,import_batch_id,file_name,merchant,business_date,total_sales,report_data,uploaded_by,created_at)
select d.id,'product',b.id,f.file_name,coalesce((select min(l.merchant) from atlas.feedme_product_sales_lines l where l.feedme_daily_sale_id=d.id),'Atlantis Bakehouse'),d.date,d.total_sales,
 jsonb_build_object('legacy_product_import',true,'payment_breakdown_verified',false),f.uploaded_by,f.uploaded_at
from atlas.feedme_daily_sales d join atlas.import_batches b on b.id=d.generic_import_batch_id join atlas.imported_files f on f.id=b.imported_file_id
where d.source_system='FeedMe Product Sales XLSX';

create or replace function atlas.import_feedme_report(p_kind text,p_file_name text,p_file_sha256 text,p_merchant text,p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 actor uuid := auth.uid(); actor_role atlas.app_role; outlet uuid; sale atlas.feedme_daily_sales;
 r jsonb; line jsonb; day date; amount numeric; tender numeric; line_total numeric;
 file_id uuid; batch_id uuid; row_count integer; new_days integer:=0; linked_days integer:=0;
 ids jsonb:='[]'::jsonb; n integer:=0;
begin
 select role into actor_role from atlas.profiles where id=actor and active;
 if actor is null or actor_role is null or actor_role not in ('owner','manager','staff','accountant') then raise exception 'Your account cannot upload sales reports.'; end if;
 if p_kind is null or p_kind not in ('daily','product') or jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Invalid FeedMe report.'; end if;
 if nullif(trim(p_file_name),'') is null or length(p_file_name)>255 or p_file_sha256 is null or p_file_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'A source filename and SHA-256 checksum are required.'; end if;
 -- This workspace maps Atlantis Bakehouse to its existing cafe outlet. Never guess a new merchant.
 if lower(trim(p_merchant)) is distinct from 'atlantis bakehouse' then raise exception 'Unknown merchant %. This workspace accepts Atlantis Bakehouse reports.',p_merchant; end if;
 select o.id into outlet from atlas.outlets o join atlas.companies c on c.id=o.company_id where c.company_key='cafe' and o.active;
 if outlet is null or (select count(*) from atlas.outlets o join atlas.companies c on c.id=o.company_id where c.company_key='cafe' and o.active)<>1 then raise exception 'The Atlantis outlet mapping must be configured before importing.'; end if;
 if actor_role<>'owner' and not exists(select 1 from atlas.staff_outlet_access where profile_id=actor and outlet_id=outlet) then raise exception 'Your account has no access to this outlet.'; end if;
 if jsonb_array_length(p_rows) not between 1 and 366 or (p_kind='product' and jsonb_array_length(p_rows)<>1) then raise exception 'Upload dated daily rows (maximum 366), or a single-day product report.'; end if;
 -- Same lock as the finance period guard: serializes imports and month closing in one order.
 perform pg_advisory_xact_lock(628431);
 if (select count(distinct value->>'date') from jsonb_array_elements(p_rows))<>jsonb_array_length(p_rows) then raise exception 'Duplicate or missing business dates in the report.'; end if;
 row_count:=case when p_kind='daily' then jsonb_array_length(p_rows) else jsonb_array_length(p_rows->0->'product_lines') end;
 if row_count is null or row_count<1 or row_count>10000 then raise exception 'No valid report rows found.'; end if;
 insert into atlas.imported_files(source_system,file_name,status,uploaded_by) values('FeedMe',p_file_name,'uploaded',actor) returning id into file_id;
 insert into atlas.import_batches(imported_file_id,import_type,source_system,status,total_rows,accepted_rows,rejected_rows,reviewed_by,reviewed_at)
 values(file_id,case when p_kind='daily' then 'FeedMe Daily Sales XLSX' else 'FeedMe Product Sales XLSX' end,'FeedMe','reviewed',row_count,row_count,0,actor,now()) returning id into batch_id;
 for r in select value from jsonb_array_elements(p_rows) loop
  if coalesce(r->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Missing or invalid business date.'; end if;
  day:=(r->>'date')::date;
  amount:=(r->>'total_sales')::numeric;
  if amount is null or amount::text in ('NaN','Infinity','-Infinity') or amount<0 or amount<>round(amount,2) or amount>999999999999.99 then raise exception 'Invalid daily total on %.',day; end if;
  if exists(select 1 from atlas.monthly_closes where status='approved' and month_start=date_trunc('month',day)::date) then raise exception 'This month is closed. Ask an owner to reopen it first.'; end if;
  if p_kind='daily' then
   tender:=0;
   for line in select to_jsonb(key) from unnest(array['cash','card','tng','duitnow','other'])key loop
    if (r->>(line#>>'{}')) is null or (r->>(line#>>'{}'))::numeric::text in ('NaN','Infinity','-Infinity') or (r->>(line#>>'{}'))::numeric<0 or (r->>(line#>>'{}'))::numeric<>round((r->>(line#>>'{}'))::numeric,2) then raise exception 'Invalid payment amount on %.',day; end if;
    tender:=tender+(r->>(line#>>'{}'))::numeric;
   end loop;
   if tender<>amount then raise exception 'Payment methods do not match the daily total on %.',day; end if;
  else
   if jsonb_typeof(r->'product_lines') is distinct from 'array' then raise exception 'Missing product lines.'; end if;
   line_total:=0;
   for line in select value from jsonb_array_elements(r->'product_lines') loop
    if not exists(select 1 from atlas.products where id=(line->>'matchedProductId')::uuid and active) then raise exception 'Match every product to an active catalog item.'; end if;
    if nullif(trim(line->>'name'),'') is null or (line->>'nett') is null or (line->>'nett')::numeric::text in ('NaN','Infinity','-Infinity') or (line->>'nett')::numeric<>round((line->>'nett')::numeric,2) then raise exception 'Invalid product amount.'; end if;
    line_total:=line_total+(line->>'nett')::numeric;
   end loop;
   if line_total<>amount then raise exception 'Product lines do not match the daily total on %.',day; end if;
  end if;
  select * into sale from atlas.feedme_daily_sales where outlet_id=outlet and date=day for update;
  if found then
   if sale.total_sales<>amount then raise exception '% already has sales of RM %. Report total RM % differs; reconcile before uploading.',day,sale.total_sales,amount; end if;
   if exists(select 1 from atlas.feedme_sales_reports where feedme_daily_sale_id=sale.id and report_kind=p_kind)
    or (p_kind='product' and exists(select 1 from atlas.feedme_product_sales_lines where feedme_daily_sale_id=sale.id)) then raise exception 'A % report is already linked to %. Nothing was imported.',p_kind,day; end if;
   linked_days:=linked_days+1;
   if p_kind='daily' then
    update atlas.feedme_daily_sales set cash=(r->>'cash')::numeric,card=(r->>'card')::numeric,tng=(r->>'tng')::numeric,duitnow=(r->>'duitnow')::numeric,other=(r->>'other')::numeric where id=sale.id;
   end if;
  else
   insert into atlas.feedme_daily_sales(outlet_id,generic_import_batch_id,source_system,source_row_id,date,total_sales,cash,card,tng,duitnow,other,status,entered_by)
   values(outlet,batch_id,case when p_kind='daily' then 'FeedMe Daily Sales XLSX' else 'FeedMe Product Sales XLSX' end,'feedme-'||p_kind||'-sales-'||day,day,amount,
    case when p_kind='daily' then (r->>'cash')::numeric else 0 end,case when p_kind='daily' then (r->>'card')::numeric else 0 end,
    case when p_kind='daily' then (r->>'tng')::numeric else 0 end,case when p_kind='daily' then (r->>'duitnow')::numeric else 0 end,
    case when p_kind='daily' then (r->>'other')::numeric else 0 end,'pending',actor) returning * into sale;
   new_days:=new_days+1;
  end if;
  insert into atlas.feedme_sales_reports(feedme_daily_sale_id,report_kind,import_batch_id,file_name,file_sha256,merchant,business_date,total_sales,report_data,uploaded_by)
  values(sale.id,p_kind,batch_id,p_file_name,p_file_sha256,trim(p_merchant),day,amount,r,actor);
  if p_kind='daily' then
   n:=n+1;
   insert into atlas.import_rows(import_batch_id,source_row_id,row_number,raw_data,normalized_data,status,target_table,target_id)
   values(batch_id,'feedme-daily-sales-'||day,coalesce((r->>'source_row_number')::integer,n),coalesce(r->'raw_data',r),r,'accepted','feedme_daily_sales',sale.id);
  else
   for line in select value from jsonb_array_elements(r->'product_lines') loop
    insert into atlas.feedme_product_sales_lines(import_batch_id,feedme_daily_sale_id,product_id,source_row_number,business_date,merchant,category,product_name,variant,product_code,quantity,gross,discount,nett,matched_product_name,status)
    values(batch_id,sale.id,(line->>'matchedProductId')::uuid,(line->>'rowNumber')::integer,day,p_merchant,line->>'category',line->>'name',line->>'variant',line->>'code',(line->>'qty')::numeric,(line->>'gross')::numeric,(line->>'discount')::numeric,(line->>'nett')::numeric,line->>'matchedProductName','accepted');
    insert into atlas.import_rows(import_batch_id,source_row_id,row_number,raw_data,normalized_data,status,target_table)
    values(batch_id,'feedme-product-sales-'||day||'-'||(line->>'rowNumber'),(line->>'rowNumber')::integer,line,line,'accepted','feedme_product_sales_lines');
   end loop;
  end if;
  ids:=ids||jsonb_build_array(sale.id);
 end loop;
 return jsonb_build_object('batch_id',batch_id,'total_rows',row_count,'new_days',new_days,'linked_days',linked_days,'sale_ids',ids,'created_at',now());
end $$;
revoke all on function atlas.import_feedme_report(text,text,text,text,jsonb) from public,anon;
grant execute on function atlas.import_feedme_report(text,text,text,text,jsonb) to authenticated;
notify pgrst,'reload schema';
