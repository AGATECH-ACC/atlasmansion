-- Keep the single-report writer outside the REST API; the public entry point requires a pair.
create schema if not exists atlas_private;
revoke all on schema atlas_private from public,anon;
grant usage on schema atlas_private to authenticated;
create or replace function atlas_private.import_feedme_report(p_kind text,p_file_name text,p_file_sha256 text,p_merchant text,p_rows jsonb)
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
revoke all on function atlas_private.import_feedme_report(text,text,text,text,jsonb) from public,anon;
grant execute on function atlas_private.import_feedme_report(text,text,text,text,jsonb) to authenticated;

create function atlas.import_feedme_daily_pair(p_product jsonb,p_daily jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 actor_role atlas.app_role; outlet uuid; sale atlas.feedme_daily_sales;
 product_row jsonb; daily_row jsonb; document jsonb; day date; amount numeric;
 has_product boolean:=false; has_daily boolean:=false; was_existing boolean;
 result jsonb; batches jsonb:='[]'::jsonb; saved_rows integer:=0;
begin
 select role into actor_role from atlas.profiles where id=auth.uid() and active;
 if auth.uid() is null or actor_role is null or actor_role not in ('owner','manager','staff','accountant') then raise exception 'Your account cannot upload sales reports.'; end if;
 foreach document in array array[p_product,p_daily] loop
  if jsonb_typeof(document) is distinct from 'object' or jsonb_typeof(document->'rows') is distinct from 'array' then raise exception 'Both Product Sales and Daily Sales reports are required.'; end if;
  if jsonb_array_length(document->'rows')<>1 then raise exception 'Upload both reports for one business day only.'; end if;
  if nullif(trim(document->>'file_name'),'') is null or length(document->>'file_name')>255 or coalesce(document->>'file_sha256','') !~ '^[0-9a-f]{64}$' then raise exception 'Both source files and their checksums are required.'; end if;
  if lower(trim(document->>'merchant')) is distinct from 'atlantis bakehouse' then raise exception 'Both reports must be for Atlantis Bakehouse.'; end if;
 end loop;
 product_row:=p_product->'rows'->0; daily_row:=p_daily->'rows'->0;
 if coalesce(product_row->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' or (product_row->>'date') is distinct from (daily_row->>'date') then raise exception 'Product Sales and Daily Sales must have the same business date.'; end if;
 day:=(product_row->>'date')::date;
 amount:=(product_row->>'total_sales')::numeric;
 if amount is null or amount::text in ('NaN','Infinity','-Infinity') or amount<0 or amount<>round(amount,2) or amount is distinct from (daily_row->>'total_sales')::numeric then raise exception 'Product Sales and Daily Sales totals must match.'; end if;
 if jsonb_typeof(product_row->'product_lines') is distinct from 'array' then raise exception 'Product Sales must contain product lines.'; end if;
 if jsonb_array_length(product_row->'product_lines') not between 1 and 10000 then raise exception 'Product Sales must contain product lines.'; end if;
 select o.id into outlet from atlas.outlets o join atlas.companies c on c.id=o.company_id where c.company_key='cafe' and o.active;
 if outlet is null or (select count(*) from atlas.outlets o join atlas.companies c on c.id=o.company_id where c.company_key='cafe' and o.active)<>1 then raise exception 'Configure the Atlantis outlet mapping before importing.'; end if;
 if actor_role<>'owner' and not exists(select 1 from atlas.staff_outlet_access where profile_id=auth.uid() and outlet_id=outlet) then raise exception 'Your account has no access to this outlet.'; end if;
 perform pg_advisory_xact_lock(628431);
 select * into sale from atlas.feedme_daily_sales where outlet_id=outlet and date=day for update;
 was_existing:=found;
 if was_existing then
  if sale.total_sales<>amount then raise exception 'The existing daily total differs from the uploaded reports. Reconcile before uploading.'; end if;
  select exists(select 1 from atlas.feedme_sales_reports where feedme_daily_sale_id=sale.id and report_kind='product'),
         exists(select 1 from atlas.feedme_sales_reports where feedme_daily_sale_id=sale.id and report_kind='daily') into has_product,has_daily;
  if has_product and has_daily then raise exception 'Both reports are already saved for %. No duplicate record was created.',day; end if;
  if has_product then
   -- Legacy source files have no hash. Compare line contents as multisets, preserving duplicate lines.
   if exists(
    with incoming as (select jsonb_build_array((l->>'matchedProductId')::uuid,l->>'name',coalesce(l->>'variant',''),coalesce(l->>'code',''),(l->>'qty')::numeric,round((l->>'gross')::numeric,2),round((l->>'discount')::numeric,2),round((l->>'nett')::numeric,2)) as value from jsonb_array_elements(product_row->'product_lines') l),
    saved as (select jsonb_build_array(product_id,product_name,coalesce(variant,''),coalesce(product_code,''),quantity,round(gross,2),round(discount,2),round(nett,2)) as value from atlas.feedme_product_sales_lines where feedme_daily_sale_id=sale.id),
    diff as ((select * from incoming except all select * from saved) union all (select * from saved except all select * from incoming)) select 1 from diff
   ) then raise exception 'The uploaded Product Sales lines differ from the saved product report. Reconcile before uploading.'; end if;
  end if;
  if has_daily and ((daily_row->>'cash')::numeric is distinct from sale.cash or (daily_row->>'card')::numeric is distinct from sale.card or (daily_row->>'tng')::numeric is distinct from sale.tng or (daily_row->>'duitnow')::numeric is distinct from sale.duitnow or (daily_row->>'other')::numeric is distinct from sale.other) then raise exception 'The uploaded Daily Sales payments differ from the saved daily report.'; end if;
 end if;
 -- The two helper calls are a single database transaction. A failure rolls back both.
 if not has_product then
  result:=atlas_private.import_feedme_report('product',p_product->>'file_name',p_product->>'file_sha256',p_product->>'merchant',p_product->'rows');
  batches:=batches||jsonb_build_array(result->>'batch_id'); saved_rows:=saved_rows+(result->>'total_rows')::integer;
 end if;
 if not has_daily then
  result:=atlas_private.import_feedme_report('daily',p_daily->>'file_name',p_daily->>'file_sha256',p_daily->>'merchant',p_daily->'rows');
  batches:=batches||jsonb_build_array(result->>'batch_id'); saved_rows:=saved_rows+(result->>'total_rows')::integer;
 end if;
 return jsonb_build_object('sale_id',result->'sale_ids'->>0,'batch_id',result->>'batch_id','total_rows',saved_rows,'new_days',case when was_existing then 0 else 1 end,'linked_days',case when was_existing then 1 else 0 end,'created_at',now());
end $$;
revoke all on function atlas.import_feedme_daily_pair(jsonb,jsonb) from public,anon;
grant execute on function atlas.import_feedme_daily_pair(jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
