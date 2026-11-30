-- One reporting ledger for the dashboard, P&L exports and month close.
-- Imported invoices and unclassified bills require explicit reconciliation.
create table atlas.event_sales (
  id uuid primary key default gen_random_uuid(), legacy_id text unique,
  date date not null, type text not null check(type in ('Catering','Gift Box','Full Moon','Supply')),
  amount numeric(12,2) not null check(amount > 0),
  customer_source text not null check(customer_source in ('Atlas','Atlantis')),
  created_by uuid references atlas.profiles(id) default auth.uid(), created_at timestamptz not null default now()
);
create table atlas.finance_source_rules (
  source_table text not null check(source_table in ('invoices','supplier_bills','expenses','event_sales','catering_jobs')),
  source_id uuid not null, treatment text not null check(treatment in ('include','duplicate','balance_sheet')),
  matched_table text, matched_id uuid,
  company_key text check(company_key in ('bakery','cafe')),
  account_group text check(account_group in ('revenue','cogs','opex')),
  category text, reason text not null check(length(btrim(reason)) >= 5),
  reviewed_by uuid references atlas.profiles(id) default auth.uid(), updated_at timestamptz not null default now(),
  primary key(source_table,source_id),
  check(treatment <> 'duplicate' or (matched_table is not null and matched_id is not null))
);
create table atlas.finance_adjustments (
  id uuid primary key default gen_random_uuid(), date date not null,
  company_key text not null check(company_key in ('bakery','cafe')),
  account_group text not null check(account_group in ('revenue','cogs','opex')),
  category text not null check(length(btrim(category)) > 0), amount numeric(12,2) not null check(amount <> 0),
  reason text not null check(length(btrim(reason)) >= 5), created_by uuid references atlas.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create table atlas.finance_close_history (
  id uuid primary key default gen_random_uuid(), close_id uuid not null,
  snapshot jsonb not null, reason text not null, actor_id uuid references atlas.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
alter table atlas.monthly_closes add column report jsonb, add column review_note text;

-- Use the existing trusted profile role, never editable JWT user metadata.
create function atlas.finance_can_write() returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from atlas.profiles where id=auth.uid() and active and role::text in ('owner','manager'));
$$;
create function atlas.finance_can_read() returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from atlas.profiles where id=auth.uid() and active and role::text in ('owner','manager','accountant','viewer'));
$$;
do $$ declare t text; begin
 foreach t in array array['event_sales','finance_source_rules','finance_adjustments','finance_close_history'] loop
  execute format('alter table atlas.%I enable row level security',t);
  execute format('grant select,insert,update,delete on atlas.%I to authenticated',t);
  execute format('create policy finance_read on atlas.%I for select to authenticated using (atlas.finance_can_read())',t);
  execute format('create policy finance_insert on atlas.%I for insert to authenticated with check (atlas.finance_can_write())',t);
  if t <> 'finance_close_history' then
   execute format('create policy finance_update on atlas.%I for update to authenticated using (atlas.finance_can_write()) with check (atlas.finance_can_write())',t);
   execute format('create policy finance_delete on atlas.%I for delete to authenticated using (atlas.finance_can_write())',t);
  end if;
 end loop;
end $$;

-- Each economic source appears once. Payments and payouts settle balances; they
-- are not a second expense/revenue. Linked catering invoices represent the job.
create view atlas.finance_sources with(security_invoker=true) as
select * from (select 'feedme_daily_sales'::text source_table, s.id source_id, s.date line_date,
  coalesce(o.name,'POS')||' '||s.date::text reference, s.total_sales::numeric amount,
  'revenue'::text account_group, 'POS sales'::text category, c.company_key,
  s.status::text status, s.status='approved' eligible, false needs_review,
  0::numeric outstanding_ar, null::uuid allocation_owner
from atlas.feedme_daily_sales s left join atlas.outlets o on o.id=s.outlet_id left join atlas.companies c on c.id=o.company_id
union all
select 'invoices', i.id, i.invoice_date, i.invoice_ref, i.amount,
  'revenue','Invoice sales',i.company_key,i.status::text,
  i.status='approved' and i.catering_job_id is null,
  i.external_source is not null and i.catering_job_id is null,
  case when i.paid_at is not null then 0 else coalesce(i.balance_due,i.amount) end,
  null::uuid
from atlas.invoices i
union all
select 'catering_jobs', j.id, coalesce(j.event_date,(j.created_at at time zone 'Asia/Kuala_Lumpur')::date),j.job_ref,j.total_amount,
  'revenue','Catering sales',null,j.status::text,
  j.status in ('delivered','balance_due','invoiced','completed'),false,
  greatest(0,j.total_amount-(case when j.deposit_paid_at is not null then j.deposit_amount else 0 end)-(case when j.balance_paid_at is not null then j.balance_amount else 0 end)),j.id
from atlas.catering_jobs j
union all
select 'event_sales',e.id,e.date,e.type||' / '||e.customer_source,e.amount,'revenue','Event sales',
  case when e.customer_source='Atlantis' then 'cafe' else null end,'approved',true,false,0,null::uuid from atlas.event_sales e
union all
select 'expenses',e.id,e.date,coalesce(nullif(e.description,''),e.category),e.amount,
  case when e.category in ('ingredients','packaging') then 'cogs' else 'opex' end,e.category,null,e.status::text,e.status='approved',false,0,e.id
from atlas.expenses e
union all
select 'supplier_bills',b.id,b.bill_date,coalesce(s.name,'Supplier')||' bill',b.amount,'opex','Supplier bills',null,b.status::text,b.status='approved',true,0,null::uuid
from atlas.supplier_bills b left join atlas.suppliers s on s.id=b.supplier_id
union all
select 'finance_adjustments',a.id,a.date,a.reason,a.amount,a.account_group,a.category,a.company_key,'approved',true,false,0,null::uuid from atlas.finance_adjustments a) sources where atlas.finance_can_read();

create view atlas.finance_review with(security_invoker=true) as
select s.*,r.treatment,r.matched_table,r.matched_id,r.reason,
  coalesce(r.company_key,s.company_key) reporting_company,
  coalesce(r.account_group,s.account_group) reporting_group,coalesce(nullif(r.category,''),s.category) reporting_category,
  case
   when not s.eligible then case when s.status in ('pending','draft') and s.source_table in ('feedme_daily_sales','expenses','supplier_bills') then 'Awaiting approval' else null end
   when r.treatment='duplicate' and not exists(select 1 from atlas.finance_sources m left join atlas.finance_source_rules mr on mr.source_table=m.source_table and mr.source_id=m.source_id where m.source_table=r.matched_table and m.source_id=r.matched_id and m.eligible and (not m.needs_review or mr.treatment='include') and coalesce(mr.treatment,'include')='include') then 'Linked source is missing, unapproved or unresolved'
   when r.treatment in ('duplicate','balance_sheet') then null
   when s.needs_review and r.source_id is null then 'Reconcile before including in P&L'
   when s.allocation_owner is not null and r.company_key is null and abs(coalesce((select sum(a.allocation_percent) from atlas.company_allocations a where a.owner_table=s.source_table and a.owner_id=s.source_id),0)-100)>0.01 then 'Company allocation must total 100%'
   when s.allocation_owner is null and coalesce(r.company_key,s.company_key) is null and s.source_table<>'event_sales' then 'Select a company'
   else null end issue
from atlas.finance_sources s left join atlas.finance_source_rules r on r.source_table=s.source_table and r.source_id=s.source_id;

-- Allocate in integer cents. Assign any rounding remainder to the final company.
create view atlas.finance_report_lines with(security_invoker=true) as
with weights as (
 select r.*,w.company_key allocated_company,w.percent,
 row_number() over(partition by r.source_table,r.source_id order by w.company_key) rn,
 count(*) over(partition by r.source_table,r.source_id) n
 from atlas.finance_review r cross join lateral (
  select r.reporting_company company_key,100::numeric percent where r.reporting_company is not null
  union all select c.company_key,a.allocation_percent from atlas.company_allocations a join atlas.companies c on c.id=a.company_id
   where r.reporting_company is null and r.allocation_owner is not null and a.owner_table=r.source_table and a.owner_id=r.source_id
  union all select k,50::numeric from (values('bakery'),('cafe')) v(k) where r.source_table='event_sales' and r.reporting_company is null
 ) w where r.eligible and r.issue is null and coalesce(r.treatment,'include')='include'
), rounded as (
 select *,round(amount*percent/100,2) part,round(outstanding_ar*percent/100,2) ar_part from weights
)
select source_table,source_id,line_date,reference,allocated_company company_key,reporting_group account_group,reporting_category category,
 case when rn=n then amount-coalesce(sum(part) over(partition by source_table,source_id order by rn rows between unbounded preceding and 1 preceding),0) else part end::numeric(12,2) amount,
 case when rn=n then outstanding_ar-coalesce(sum(ar_part) over(partition by source_table,source_id order by rn rows between unbounded preceding and 1 preceding),0) else ar_part end::numeric(12,2) outstanding_ar
from rounded;

-- Preserve the legacy view contract so the existing company dashboard consumes
-- the exact same approved/reconciled numbers as the new report.
create or replace view atlas.company_finance_lines with(security_invoker=true) as
select c.id company_id,l.company_key,c.name company_name,date_trunc('month',l.line_date)::date line_month,l.line_date,l.source_table,l.source_id,
 case when l.account_group<>'revenue' then 'expense' when l.source_table='feedme_daily_sales' then 'feedme_revenue' else 'catering_collected' end::text line_type,l.amount
from atlas.finance_report_lines l join atlas.companies c on c.company_key=l.company_key
union all
select c.id,l.company_key,c.name,date_trunc('month',l.line_date)::date,l.line_date,l.source_table,l.source_id,'catering_ar',l.outstanding_ar
from atlas.finance_report_lines l join atlas.companies c on c.company_key=l.company_key where l.outstanding_ar<>0;

grant select on atlas.finance_sources,atlas.finance_review,atlas.finance_report_lines to authenticated;

-- Single statement snapshot: no pagination limit and no torn reads across tables.
create function atlas.finance_report(p_start date,p_end date) returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not atlas.finance_can_read() then raise exception 'Finance access required'; end if;
 if p_start is null or p_end is null or p_end<p_start then raise exception 'Choose a valid date range'; end if;
 return jsonb_build_object('version',1,'start',p_start,'end',p_end,'generated_at',now(),
  'lines',coalesce((select jsonb_agg(to_jsonb(l) order by line_date,source_table,source_id,company_key) from atlas.finance_report_lines l where line_date between p_start and p_end),'[]'::jsonb),
  'review',coalesce((select jsonb_agg(to_jsonb(r) order by line_date,source_table,source_id) from atlas.finance_review r where line_date between p_start and p_end),'[]'::jsonb));
end $$;

create function atlas.validate_finance_rule() returns trigger language plpgsql security invoker set search_path='' as $$
declare s atlas.finance_sources%rowtype; m atlas.finance_sources%rowtype;
begin
 if tg_op='UPDATE' and (old.source_table<>new.source_table or old.source_id<>new.source_id) then raise exception 'Source identity cannot be changed'; end if;
 select * into s from atlas.finance_sources where source_table=new.source_table and source_id=new.source_id;
 if not found then raise exception 'Source record not found'; end if;
 if new.source_table='invoices' and exists(select 1 from atlas.invoices where id=new.source_id and catering_job_id is not null) then raise exception 'Linked catering invoices are reported through their job'; end if;
 if new.treatment='duplicate' then
  select * into m from atlas.finance_sources where source_table=new.matched_table and source_id=new.matched_id;
  if not found or (new.source_table=new.matched_table and new.source_id=new.matched_id) or (m.account_group='revenue')<>(s.account_group='revenue') then raise exception 'Choose a different matching revenue/cost record'; end if;
  if exists(select 1 from atlas.finance_source_rules where source_table=new.matched_table and source_id=new.matched_id and treatment<>'include') then raise exception 'The matching record must be included in P&L'; end if;
 end if;
 if s.account_group='revenue' and coalesce(new.account_group,'revenue')<>'revenue' then raise exception 'Sales must remain revenue'; end if;
 if s.account_group<>'revenue' and new.account_group='revenue' then raise exception 'Costs cannot be classified as revenue'; end if;
 new.reviewed_by=auth.uid(); new.updated_at=now(); return new;
end $$;
create trigger finance_rule_validation before insert or update on atlas.finance_source_rules for each row execute function atlas.validate_finance_rule();

-- All close writes are recalculated on the server. An approved report is frozen
-- and can only be reopened by an owner with a retained revision and reason.
create function atlas.validate_finance_close() returns trigger language plpgsql security invoker set search_path='' as $$
declare r jsonb; owner_ok boolean;
begin
 perform pg_advisory_xact_lock(628431);
 if not atlas.finance_can_write() then raise exception 'Finance write access required'; end if;
 select exists(select 1 from atlas.profiles where id=auth.uid() and active and role::text='owner') into owner_ok;
 if tg_op='DELETE' then
  if old.status='approved' then raise exception 'Reopen the month before deleting a draft'; end if;
  return old;
 end if;
 if new.month_start<>date_trunc('month',new.month_start)::date then raise exception 'Use the first day of a month'; end if;
 if tg_op='UPDATE' and old.month_start<>new.month_start then raise exception 'The close month cannot be changed'; end if;
 if tg_op='UPDATE' and old.status='approved' then
  if not owner_ok or new.status<>'draft' or length(btrim(coalesce(new.review_note,'')))<5 then raise exception 'An owner must reopen this month with a reason'; end if;
  insert into atlas.finance_close_history(close_id,snapshot,reason) values(old.id,to_jsonb(old),new.review_note);
 end if;
 if new.status not in ('draft','approved') then raise exception 'Use draft or approved'; end if;
 r=atlas.finance_report(new.month_start,(new.month_start+interval '1 month - 1 day')::date);
 if new.status='approved' then
  if not owner_ok then raise exception 'Only an owner can close a month'; end if;
  if (new.month_start+interval '1 month')::date>(now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Wait until the month has ended'; end if;
  if length(btrim(coalesce(new.review_note,'')))<5 then raise exception 'Confirm completeness with a close note'; end if;
  if exists(select 1 from jsonb_array_elements(r->'review') x where x->>'issue' is not null) then raise exception 'Resolve all reconciliation and approval issues before closing'; end if;
  if jsonb_array_length(r->'lines')=0 then raise exception 'There are no reportable records for this month'; end if;
 end if;
 new.report=r;
 select coalesce(sum((x->>'amount')::numeric) filter(where x->>'account_group'='revenue' and x->>'company_key'='bakery'),0),
 coalesce(sum((x->>'amount')::numeric) filter(where x->>'account_group'='revenue' and x->>'company_key'='cafe'),0),
 coalesce(sum((x->>'amount')::numeric) filter(where x->>'account_group'<>'revenue'),0),coalesce(sum((x->>'outstanding_ar')::numeric),0)
 into new.feedme_main,new.feedme_kiosk,new.total_expenses,new.outstanding_ar from jsonb_array_elements(r->'lines') x;
 new.catering_collected=0; new.net_profit=new.feedme_main+new.feedme_kiosk-new.total_expenses;
 new.closed_at=case when new.status='approved' then now() else null end;
 new.closed_by=case when new.status='approved' then auth.uid() else null end;
 return new;
end $$;
create trigger validate_finance_close before insert or update or delete on atlas.monthly_closes for each row execute function atlas.validate_finance_close();

-- Serialize source changes with close; reject changes affecting an approved
-- period. Invoice payment settlements may continue without changing earnings.
create function atlas.guard_closed_finance_period() returns trigger language plpgsql security invoker set search_path='' as $$
declare a jsonb; b jsonb; d date; ident uuid; source text;
begin
 perform pg_advisory_xact_lock(628431);
 a=case when tg_op='INSERT' then '{}'::jsonb else to_jsonb(old) end;
 b=case when tg_op='DELETE' then '{}'::jsonb else to_jsonb(new) end;
 if tg_op='UPDATE' and tg_table_name='catering_jobs' and (a-array['deposit_paid_at','balance_paid_at'])=(b-array['deposit_paid_at','balance_paid_at']) then return new; end if;
 if tg_op='UPDATE' and tg_table_name='invoices' and
 (a-array['paid_at','balance_due','updated_at','pdf_url'])=(b-array['paid_at','balance_due','updated_at','pdf_url']) then return new; end if;
 if tg_op='UPDATE' and tg_table_name='company_allocations' and (a->>'owner_id'<>b->>'owner_id' or a->>'owner_table'<>b->>'owner_table') then raise exception 'Allocation identity cannot change'; end if;
 if tg_table_name in ('finance_source_rules','company_allocations') then
  source=coalesce(b->>'source_table',b->>'owner_table',a->>'source_table',a->>'owner_table');
  ident=coalesce(b->>'source_id',b->>'owner_id',a->>'source_id',a->>'owner_id')::uuid;
  select line_date into d from atlas.finance_sources where source_table=source and source_id=ident;
  if exists(select 1 from atlas.monthly_closes where status='approved' and month_start=date_trunc('month',d)::date) then raise exception 'This month is closed. Ask an owner to reopen it first.'; end if;
 else
  foreach a in array array[a,b] loop
   d=coalesce(a->>tg_argv[0],a->>'created_at')::date;
   if exists(select 1 from atlas.monthly_closes where status='approved' and month_start=date_trunc('month',d)::date) then raise exception 'This month is closed. Ask an owner to reopen it first.'; end if;
  end loop;
 end if;
 if tg_op='DELETE' then return old; else return new; end if;
end $$;
do $$ declare t text; d text; begin
 for t,d in select * from(values('feedme_daily_sales','date'),('expenses','date'),('invoices','invoice_date'),('catering_jobs','event_date'),('event_sales','date'),('supplier_bills','bill_date'),('finance_adjustments','date'),('finance_source_rules',''),('company_allocations','')) x(t,d) loop
 execute format('create trigger guard_closed_finance_period before insert or update or delete on atlas.%I for each row execute function atlas.guard_closed_finance_period(%L)',t,d);
 end loop;
end $$;
revoke all on function atlas.finance_report(date,date),atlas.finance_can_write(),atlas.finance_can_read(),atlas.validate_finance_rule(),atlas.validate_finance_close(),atlas.guard_closed_finance_period() from public,anon;
grant execute on function atlas.finance_report(date,date),atlas.finance_can_write(),atlas.finance_can_read() to authenticated;
notify pgrst,'reload schema';
