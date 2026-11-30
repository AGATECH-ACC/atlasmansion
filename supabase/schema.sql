create extension if not exists "pgcrypto";

create schema if not exists atlas;

-- Atlas Maison is the first AGA OneSystem client. ERP tables live in the
-- atlas schema so public stays clean and future clients can have isolated
-- Supabase projects with the same schema contract.
set search_path = atlas, public, auth;

do $$
begin
  create type app_role as enum ('owner', 'manager', 'staff', 'accountant', 'viewer');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type approval_status as enum ('draft', 'pending', 'approved', 'rejected', 'voided');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type import_status as enum ('uploaded', 'mapped', 'reviewed', 'accepted', 'rejected');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type catering_status as enum ('enquiry', 'quoted', 'confirmed', 'production', 'delivered', 'balance_due', 'invoiced', 'completed', 'cancelled');
exception when duplicate_object then null;
end $$;

-- Supabase 2026 note:
-- New non-public schemas may not be exposed to the Data API automatically.
-- Expose the atlas schema in Supabase API settings before connecting the app.
-- Keep RLS enabled and grant API access intentionally when connecting the app.
grant usage on schema atlas to authenticated;
alter role authenticator set pgrst.db_schemas = 'public, atlas';
notify pgrst, 'reload config';

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role app_role not null default 'staff',
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists client_settings (
  client_key text primary key,
  business_name text not null,
  default_currency text not null default 'MYR',
  timezone text not null default 'Asia/Kuala_Lumpur',
  enabled_modules text[] not null default '{}',
  approval_rules jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists companies (
  id uuid primary key default gen_random_uuid(),
  company_key text not null unique,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint companies_company_key_check check (company_key in ('bakery', 'cafe'))
);

create table if not exists outlets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id),
  name text not null unique,
  outlet_type text not null default 'retail',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists staff_outlet_access (
  profile_id uuid not null references profiles(id) on delete cascade,
  outlet_id uuid not null references outlets(id) on delete cascade,
  primary key (profile_id, outlet_id)
);

create table if not exists staff_members (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  role app_role not null default 'staff',
  phone text,
  outlets text[] not null default '{}',
  shift_name text not null default 'General shift',
  shift_date date,
  shift_status text not null default 'covered',
  employment_status text not null default 'active',
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists outlet_shifts (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id),
  shift_date date not null,
  shift_name text not null,
  opened_by uuid references profiles(id),
  closed_by uuid references profiles(id),
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists product_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  reporting_group text not null default 'bakery',
  created_at timestamptz not null default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references product_categories(id),
  name text not null unique,
  sku text unique,
  default_price numeric(10,2),
  image_url text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table products add column if not exists image_url text;

create table if not exists imported_files (
  id uuid primary key default gen_random_uuid(),
  client_key text not null default 'atlas-maison',
  source_system text not null,
  file_name text not null,
  storage_path text,
  status import_status not null default 'uploaded',
  uploaded_by uuid references profiles(id),
  uploaded_at timestamptz not null default now()
);

create table if not exists import_batches (
  id uuid primary key default gen_random_uuid(),
  client_key text not null default 'atlas-maison',
  imported_file_id uuid references imported_files(id),
  import_type text not null,
  source_system text not null,
  status import_status not null default 'uploaded',
  total_rows integer not null default 0,
  accepted_rows integer not null default 0,
  rejected_rows integer not null default 0,
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists import_rows (
  id uuid primary key default gen_random_uuid(),
  import_batch_id uuid not null references import_batches(id) on delete cascade,
  source_row_id text,
  row_number integer not null,
  raw_data jsonb not null,
  normalized_data jsonb,
  status import_status not null default 'uploaded',
  target_table text,
  target_id uuid,
  created_at timestamptz not null default now(),
  unique (import_batch_id, row_number)
);

create table if not exists field_mappings (
  id uuid primary key default gen_random_uuid(),
  client_key text not null default 'atlas-maison',
  source_system text not null,
  import_type text not null,
  source_field text not null,
  target_field text not null,
  transform_rule text,
  required boolean not null default false,
  created_at timestamptz not null default now(),
  unique (client_key, source_system, import_type, source_field)
);

create table if not exists validation_errors (
  id uuid primary key default gen_random_uuid(),
  import_row_id uuid not null references import_rows(id) on delete cascade,
  field_name text,
  error_code text not null,
  message text not null,
  severity text not null default 'error',
  created_at timestamptz not null default now()
);

create table if not exists feedme_import_batches (
  id uuid primary key default gen_random_uuid(),
  imported_file_id uuid references imported_files(id),
  outlet_id uuid references outlets(id),
  business_date date,
  status import_status not null default 'uploaded',
  total_rows integer not null default 0,
  accepted_rows integer not null default 0,
  rejected_rows integer not null default 0,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists feedme_daily_sales (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id),
  import_batch_id uuid references feedme_import_batches(id),
  generic_import_batch_id uuid references import_batches(id),
  source_system text,
  source_row_id text,
  date date not null,
  total_sales numeric(10,2) not null,
  cash numeric(10,2) not null default 0,
  card numeric(10,2) not null default 0,
  tng numeric(10,2) not null default 0,
  duitnow numeric(10,2) not null default 0,
  other numeric(10,2) not null default 0,
  status approval_status not null default 'draft',
  entered_by uuid references profiles(id),
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  unique (outlet_id, date)
);

create table if not exists feedme_product_sales_lines (
  id uuid primary key default gen_random_uuid(),
  import_batch_id uuid references import_batches(id) on delete cascade,
  feedme_daily_sale_id uuid references feedme_daily_sales(id) on delete set null,
  product_id uuid references products(id),
  source_row_number integer not null,
  business_date date not null,
  merchant text,
  category text,
  product_name text not null,
  variant text,
  product_code text,
  quantity numeric(10,2) not null default 0,
  gross numeric(10,2) not null default 0,
  discount numeric(10,2) not null default 0,
  nett numeric(10,2) not null default 0,
  matched_product_name text,
  status import_status not null default 'accepted',
  created_at timestamptz not null default now(),
  unique (import_batch_id, source_row_number)
);

create table if not exists payment_breakdowns (
  id uuid primary key default gen_random_uuid(),
  feedme_daily_sale_id uuid not null references feedme_daily_sales(id) on delete cascade,
  method text not null,
  amount numeric(10,2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists supplier_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists supplier_categories_name_ci_idx on supplier_categories (lower(name));

insert into supplier_categories (name)
values ('Ingredients'), ('Packaging'), ('Delivery'), ('Utilities'), ('Staff Cost'), ('Misc')
on conflict (name) do nothing;

create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text references supplier_categories(name) on update cascade on delete restrict,
  contact_name text,
  phone text,
  email text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into supplier_categories (name)
select distinct btrim(category)
from suppliers
where category is not null and btrim(category) <> ''
on conflict (name) do nothing;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'suppliers_category_fkey'
      and conrelid = 'atlas.suppliers'::regclass
  ) then
    alter table suppliers
      add constraint suppliers_category_fkey
      foreign key (category)
      references supplier_categories(name)
      on update cascade
      on delete restrict;
  end if;
end $$;

create index if not exists suppliers_category_idx on suppliers (category);

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  category text not null,
  amount numeric(10,2) not null,
  supplier_id uuid references suppliers(id),
  description text,
  receipt_url text,
  source_system text,
  source_row_id text,
  import_batch_id uuid references import_batches(id),
  status approval_status not null default 'draft',
  entered_by uuid references profiles(id),
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  constraint expense_category_check check (category in ('ingredients', 'packaging', 'utilities', 'staff', 'delivery', 'misc'))
);

create table if not exists company_allocations (
  id uuid primary key default gen_random_uuid(),
  owner_table text not null,
  owner_id uuid not null,
  company_id uuid not null references companies(id),
  allocation_percent numeric(5,2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_allocations_owner_table_check check (owner_table in ('catering_jobs', 'expenses')),
  constraint company_allocations_percent_check check (allocation_percent > 0 and allocation_percent <= 100),
  unique (owner_table, owner_id, company_id)
);

create index if not exists company_allocations_owner_idx on company_allocations (owner_table, owner_id);
create index if not exists company_allocations_company_idx on company_allocations (company_id);

create table if not exists supplier_bills (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid references suppliers(id),
  bill_date date not null,
  due_date date,
  amount numeric(10,2) not null,
  status approval_status not null default 'draft',
  document_url text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists finance_corrections (
  id uuid primary key default gen_random_uuid(),
  owner_table text not null,
  owner_id uuid not null,
  correction_type text not null,
  amount_delta numeric(10,2),
  reason text not null,
  status approval_status not null default 'pending',
  requested_by uuid references profiles(id),
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists payouts (
  id uuid primary key default gen_random_uuid(),
  payout_ref text unique not null,
  payee_type text not null,
  payee_name text not null,
  amount numeric(10,2) not null,
  scheduled_for date,
  status approval_status not null default 'draft',
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists monthly_closes (
  id uuid primary key default gen_random_uuid(),
  month_start date not null unique,
  feedme_main numeric(10,2) not null default 0,
  feedme_kiosk numeric(10,2) not null default 0,
  catering_collected numeric(10,2) not null default 0,
  total_expenses numeric(10,2) not null default 0,
  outstanding_ar numeric(10,2) not null default 0,
  net_profit numeric(10,2) not null default 0,
  status approval_status not null default 'draft',
  closed_by uuid references profiles(id),
  closed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  email text,
  company text,
  source text,
  created_at timestamptz not null default now()
);

create table if not exists enquiries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references clients(id),
  channel text not null default 'whatsapp',
  received_at timestamptz not null default now(),
  message text,
  status text not null default 'new',
  assigned_to uuid references profiles(id)
);

create table if not exists catering_jobs (
  id uuid primary key default gen_random_uuid(),
  job_ref text not null unique,
  enquiry_id uuid references enquiries(id),
  client_id uuid references clients(id),
  client_name text not null,
  event_date date,
  event_type text not null default 'other',
  total_amount numeric(10,2) not null default 0,
  deposit_amount numeric(10,2) not null default 0,
  deposit_paid_at date,
  balance_amount numeric(10,2) not null default 0,
  balance_paid_at date,
  source_system text,
  source_row_id text,
  import_batch_id uuid references import_batches(id),
  status catering_status not null default 'enquiry',
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists quotations (
  id uuid primary key default gen_random_uuid(),
  catering_job_id uuid not null references catering_jobs(id) on delete cascade,
  quotation_ref text not null unique,
  status approval_status not null default 'draft',
  subtotal numeric(10,2) not null default 0,
  discount numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  pdf_url text,
  issued_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references quotations(id) on delete cascade,
  product_id uuid references products(id),
  description text not null,
  quantity numeric(10,2) not null,
  unit_price numeric(10,2) not null,
  line_total numeric(10,2) not null
);

create table if not exists payment_milestones (
  id uuid primary key default gen_random_uuid(),
  catering_job_id uuid not null references catering_jobs(id) on delete cascade,
  milestone_type text not null,
  due_date date,
  amount numeric(10,2) not null,
  paid_at date,
  status approval_status not null default 'pending',
  created_at timestamptz not null default now()
);

create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  catering_job_id uuid references catering_jobs(id),
  invoice_ref text not null unique,
  amount numeric(10,2) not null,
  status approval_status not null default 'draft',
  pdf_url text,
  issued_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists delivery_tasks (
  id uuid primary key default gen_random_uuid(),
  catering_job_id uuid references catering_jobs(id),
  provider text not null default 'self',
  scheduled_for timestamptz,
  status text not null default 'pending',
  proof_url text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists customer_segments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists campaigns (
  id uuid primary key default gen_random_uuid(),
  campaign_ref text unique,
  name text not null,
  objective text,
  status approval_status not null default 'draft',
  starts_on date,
  ends_on date,
  owner_id uuid references profiles(id),
  customer_segment_id uuid references customer_segments(id),
  source_system text,
  source_row_id text,
  import_batch_id uuid references import_batches(id),
  created_at timestamptz not null default now()
);

create table if not exists campaign_channels (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  channel text not null,
  handle_or_location text,
  status text not null default 'planned',
  created_at timestamptz not null default now()
);

create table if not exists promotions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references campaigns(id) on delete cascade,
  name text not null,
  discount_type text,
  discount_value numeric(10,2),
  starts_on date,
  ends_on date,
  status approval_status not null default 'draft',
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists campaign_activities (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references campaigns(id) on delete cascade,
  activity_date date not null default current_date,
  activity_type text not null,
  channel text,
  notes text,
  metric_name text,
  metric_value numeric(12,2),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists inventory_items (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text not null,
  unit text not null,
  reorder_level numeric(10,2) not null default 0,
  supplier_id uuid references suppliers(id),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists stock_counts (
  id uuid primary key default gen_random_uuid(),
  inventory_item_id uuid not null references inventory_items(id),
  outlet_id uuid references outlets(id),
  counted_at timestamptz not null default now(),
  quantity numeric(10,2) not null,
  counted_by uuid references profiles(id),
  notes text
);

create table if not exists inventory_movements (
  id uuid primary key default gen_random_uuid(),
  inventory_item_id uuid not null references inventory_items(id),
  outlet_id uuid references outlets(id),
  movement_type text not null,
  quantity numeric(10,2) not null,
  reference_type text,
  reference_id uuid,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists production_plans (
  id uuid primary key default gen_random_uuid(),
  plan_date date not null,
  outlet_id uuid references outlets(id),
  status approval_status not null default 'draft',
  prepared_by uuid references profiles(id),
  approved_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists production_batches (
  id uuid primary key default gen_random_uuid(),
  production_plan_id uuid references production_plans(id),
  batch_ref text unique not null,
  produced_at timestamptz not null default now(),
  produced_by uuid references profiles(id),
  notes text
);

create table if not exists batch_items (
  id uuid primary key default gen_random_uuid(),
  production_batch_id uuid not null references production_batches(id) on delete cascade,
  product_id uuid references products(id),
  planned_quantity numeric(10,2) not null default 0,
  produced_quantity numeric(10,2) not null default 0,
  transfer_quantity numeric(10,2) not null default 0
);

create table if not exists outlet_transfers (
  id uuid primary key default gen_random_uuid(),
  transfer_ref text unique not null,
  from_outlet_id uuid not null references outlets(id),
  to_outlet_id uuid not null references outlets(id),
  status text not null default 'draft',
  sent_at timestamptz,
  received_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists wastage_logs (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid references outlets(id),
  product_id uuid references products(id),
  log_date date not null,
  quantity numeric(10,2) not null,
  reason text not null,
  logged_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists attachments (
  id uuid primary key default gen_random_uuid(),
  owner_table text not null,
  owner_id uuid,
  owner_record_key text not null default '',
  file_name text not null,
  storage_path text not null,
  public_url text,
  file_type text,
  status text not null default 'uploaded',
  uploaded_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

alter table attachments alter column owner_id drop not null;
alter table attachments add column if not exists owner_record_key text not null default '';
alter table attachments add column if not exists public_url text;
alter table attachments add column if not exists status text not null default 'uploaded';

create table if not exists approvals (
  id uuid primary key default gen_random_uuid(),
  owner_table text not null,
  owner_id uuid not null,
  status approval_status not null default 'pending',
  requested_by uuid references profiles(id),
  decided_by uuid references profiles(id),
  decided_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references profiles(id),
  action text not null,
  owner_table text,
  owner_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists erp_route_records (
  id uuid primary key default gen_random_uuid(),
  route text not null,
  record_key text not null,
  title text not null,
  subtitle text not null default '',
  status text not null default 'Draft',
  owner text not null default 'Manager',
  next_action text not null default 'Review',
  editable_by text not null default 'Manager',
  lock_state text not null default 'Draft editable',
  amount text not null default '',
  source text not null default 'admin',
  source_tables text[] not null default '{}',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (route, record_key)
);

insert into companies (company_key, name)
values ('bakery', 'Atlas'), ('cafe', 'Atlantis')
on conflict (company_key) do update
set name = excluded.name,
    active = true;

insert into outlets (name, outlet_type, company_id)
values
  ('Main Outlet', 'main', (select id from companies where company_key = 'bakery')),
  ('Eco Botanic Kiosk', 'kiosk', (select id from companies where company_key = 'cafe'))
on conflict (name) do update
set outlet_type = excluded.outlet_type,
    company_id = excluded.company_id;

insert into client_settings (client_key, business_name, enabled_modules, approval_rules)
values (
  'atlas-maison',
  'Atlas Maison',
  array['command_center','sales','operations','finance','marketing','hr','wiki','settings'],
  '{"largeExpenseThreshold":500,"ownerApprovalRequiredFor":["payouts","supplier_bills","large_expenses","month_close","invoice_write_offs"]}'::jsonb
)
on conflict (client_key) do update
set business_name = excluded.business_name,
    enabled_modules = excluded.enabled_modules,
    approval_rules = excluded.approval_rules;

insert into product_categories (name, reporting_group)
values ('Viennoiserie', 'bakery'), ('Bread', 'bakery'), ('Gift Box', 'gift'), ('Catering', 'catering'), ('Packaging', 'operations')
on conflict (name) do nothing;

insert into company_allocations (owner_table, owner_id, company_id, allocation_percent)
select 'catering_jobs', job.id, company.id, 100
from catering_jobs job
cross join companies company
where company.company_key = 'bakery'
  and not exists (
    select 1
    from company_allocations allocation
    where allocation.owner_table = 'catering_jobs'
      and allocation.owner_id = job.id
  );

insert into company_allocations (owner_table, owner_id, company_id, allocation_percent)
select 'expenses', expense.id, company.id, 100
from expenses expense
cross join companies company
where company.company_key = 'bakery'
  and not exists (
    select 1
    from company_allocations allocation
    where allocation.owner_table = 'expenses'
      and allocation.owner_id = expense.id
  );

drop view if exists company_pnl_monthly;
drop view if exists company_finance_lines;

create view company_finance_lines
with (security_invoker = true)
as
select
  company.id as company_id,
  company.company_key,
  company.name as company_name,
  date_trunc('month', sale.date)::date as line_month,
  sale.date as line_date,
  'feedme_daily_sales'::text as source_table,
  sale.id as source_id,
  'feedme_revenue'::text as line_type,
  sale.total_sales::numeric(12,2) as amount
from feedme_daily_sales sale
join outlets outlet on outlet.id = sale.outlet_id
join companies company on company.id = outlet.company_id
where sale.status in ('pending', 'approved')

union all

select
  company.id as company_id,
  company.company_key,
  company.name as company_name,
  date_trunc('month', coalesce(job.deposit_paid_at, job.event_date, job.created_at::date))::date as line_month,
  coalesce(job.deposit_paid_at, job.event_date, job.created_at::date) as line_date,
  'catering_jobs'::text as source_table,
  job.id as source_id,
  'catering_collected'::text as line_type,
  round(job.deposit_amount * allocation.allocation_percent / 100, 2)::numeric(12,2) as amount
from catering_jobs job
join company_allocations allocation on allocation.owner_table = 'catering_jobs' and allocation.owner_id = job.id
join companies company on company.id = allocation.company_id
where job.deposit_paid_at is not null
  and job.status <> 'cancelled'

union all

select
  company.id as company_id,
  company.company_key,
  company.name as company_name,
  date_trunc('month', coalesce(job.balance_paid_at, job.event_date, job.created_at::date))::date as line_month,
  coalesce(job.balance_paid_at, job.event_date, job.created_at::date) as line_date,
  'catering_jobs'::text as source_table,
  job.id as source_id,
  'catering_collected'::text as line_type,
  round(job.balance_amount * allocation.allocation_percent / 100, 2)::numeric(12,2) as amount
from catering_jobs job
join company_allocations allocation on allocation.owner_table = 'catering_jobs' and allocation.owner_id = job.id
join companies company on company.id = allocation.company_id
where job.balance_paid_at is not null
  and job.status <> 'cancelled'

union all

select
  company.id as company_id,
  company.company_key,
  company.name as company_name,
  date_trunc('month', coalesce(job.event_date, job.created_at::date))::date as line_month,
  coalesce(job.event_date, job.created_at::date) as line_date,
  'catering_jobs'::text as source_table,
  job.id as source_id,
  'catering_ar'::text as line_type,
  round(job.deposit_amount * allocation.allocation_percent / 100, 2)::numeric(12,2) as amount
from catering_jobs job
join company_allocations allocation on allocation.owner_table = 'catering_jobs' and allocation.owner_id = job.id
join companies company on company.id = allocation.company_id
where job.deposit_paid_at is null
  and job.status <> 'cancelled'

union all

select
  company.id as company_id,
  company.company_key,
  company.name as company_name,
  date_trunc('month', coalesce(job.event_date, job.created_at::date))::date as line_month,
  coalesce(job.event_date, job.created_at::date) as line_date,
  'catering_jobs'::text as source_table,
  job.id as source_id,
  'catering_ar'::text as line_type,
  round(job.balance_amount * allocation.allocation_percent / 100, 2)::numeric(12,2) as amount
from catering_jobs job
join company_allocations allocation on allocation.owner_table = 'catering_jobs' and allocation.owner_id = job.id
join companies company on company.id = allocation.company_id
where job.balance_paid_at is null
  and job.status <> 'cancelled'

union all

select
  company.id as company_id,
  company.company_key,
  company.name as company_name,
  date_trunc('month', expense.date)::date as line_month,
  expense.date as line_date,
  'expenses'::text as source_table,
  expense.id as source_id,
  'expense'::text as line_type,
  round(expense.amount * allocation.allocation_percent / 100, 2)::numeric(12,2) as amount
from expenses expense
join company_allocations allocation on allocation.owner_table = 'expenses' and allocation.owner_id = expense.id
join companies company on company.id = allocation.company_id
where expense.status = 'approved';

create view company_pnl_monthly
with (security_invoker = true)
as
with company_totals as (
  select
    company_id,
    company_key,
    company_name,
    line_month,
    sum(case when line_type = 'feedme_revenue' then amount else 0 end)::numeric(12,2) as feedme_revenue,
    sum(case when line_type = 'catering_collected' then amount else 0 end)::numeric(12,2) as catering_collected,
    sum(case when line_type = 'expense' then amount else 0 end)::numeric(12,2) as total_expenses,
    sum(case when line_type = 'catering_ar' then amount else 0 end)::numeric(12,2) as outstanding_ar
  from company_finance_lines
  group by company_id, company_key, company_name, line_month
)
select
  company_id,
  company_key,
  company_name,
  line_month as month_start,
  feedme_revenue,
  catering_collected,
  (feedme_revenue + catering_collected)::numeric(12,2) as total_revenue,
  total_expenses,
  outstanding_ar,
  (feedme_revenue + catering_collected - total_expenses)::numeric(12,2) as net_profit
from company_totals

union all

select
  null::uuid as company_id,
  'combined'::text as company_key,
  'Combined'::text as company_name,
  line_month as month_start,
  sum(case when line_type = 'feedme_revenue' then amount else 0 end)::numeric(12,2) as feedme_revenue,
  sum(case when line_type = 'catering_collected' then amount else 0 end)::numeric(12,2) as catering_collected,
  sum(case when line_type in ('feedme_revenue', 'catering_collected') then amount else 0 end)::numeric(12,2) as total_revenue,
  sum(case when line_type = 'expense' then amount else 0 end)::numeric(12,2) as total_expenses,
  sum(case when line_type = 'catering_ar' then amount else 0 end)::numeric(12,2) as outstanding_ar,
  (
    sum(case when line_type in ('feedme_revenue', 'catering_collected') then amount else 0 end)
    - sum(case when line_type = 'expense' then amount else 0 end)
  )::numeric(12,2) as net_profit
from company_finance_lines
group by line_month;

insert into storage.buckets (id, name, public)
values ('erp-documents', 'erp-documents', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('expense-receipts', 'expense-receipts', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

alter table profiles enable row level security;
alter table client_settings enable row level security;
alter table companies enable row level security;
alter table outlets enable row level security;
alter table staff_outlet_access enable row level security;
alter table staff_members enable row level security;
alter table outlet_shifts enable row level security;
alter table product_categories enable row level security;
alter table products enable row level security;
alter table imported_files enable row level security;
alter table import_batches enable row level security;
alter table import_rows enable row level security;
alter table field_mappings enable row level security;
alter table validation_errors enable row level security;
alter table feedme_import_batches enable row level security;
alter table feedme_daily_sales enable row level security;
alter table feedme_product_sales_lines enable row level security;
alter table payment_breakdowns enable row level security;
alter table supplier_categories enable row level security;
alter table suppliers enable row level security;
alter table expenses enable row level security;
alter table company_allocations enable row level security;
alter table supplier_bills enable row level security;
alter table finance_corrections enable row level security;
alter table payouts enable row level security;
alter table monthly_closes enable row level security;
alter table clients enable row level security;
alter table enquiries enable row level security;
alter table catering_jobs enable row level security;
alter table quotations enable row level security;
alter table quotation_items enable row level security;
alter table payment_milestones enable row level security;
alter table invoices enable row level security;
alter table delivery_tasks enable row level security;
alter table customer_segments enable row level security;
alter table campaigns enable row level security;
alter table campaign_channels enable row level security;
alter table promotions enable row level security;
alter table campaign_activities enable row level security;
alter table inventory_items enable row level security;
alter table stock_counts enable row level security;
alter table inventory_movements enable row level security;
alter table production_plans enable row level security;
alter table production_batches enable row level security;
alter table batch_items enable row level security;
alter table outlet_transfers enable row level security;
alter table wastage_logs enable row level security;
alter table attachments enable row level security;
alter table approvals enable row level security;
alter table activity_logs enable row level security;
alter table erp_route_records enable row level security;

grant select, insert, update, delete on all tables in schema atlas to authenticated;
grant select on company_finance_lines to authenticated;
grant select on company_pnl_monthly to authenticated;
grant usage, select on all sequences in schema atlas to authenticated;

-- Atlas Maison operating policy:
-- every signed-in workspace user can create, read, update and delete ERP records.
-- Keep the four policies explicit so CRUD support is easy to audit and test.
do $$
declare
  table_name text;
begin
  for table_name in
    select tablename
    from pg_tables
    where schemaname = 'atlas'
  loop
    execute format('alter table atlas.%I enable row level security', table_name);

    execute format('drop policy if exists authenticated_access on atlas.%I', table_name);
    execute format('drop policy if exists authenticated_select on atlas.%I', table_name);
    execute format('drop policy if exists authenticated_insert on atlas.%I', table_name);
    execute format('drop policy if exists authenticated_update on atlas.%I', table_name);
    execute format('drop policy if exists authenticated_delete on atlas.%I', table_name);

    execute format('create policy authenticated_select on atlas.%I for select to authenticated using (true)', table_name);
    execute format('create policy authenticated_insert on atlas.%I for insert to authenticated with check (true)', table_name);
    execute format('create policy authenticated_update on atlas.%I for update to authenticated using (true) with check (true)', table_name);
    execute format('create policy authenticated_delete on atlas.%I for delete to authenticated using (true)', table_name);
  end loop;
end $$;

-- Supplier categories are readable by signed-in staff, but only finance/management roles
-- can change the shared option list.
drop policy if exists authenticated_insert on supplier_categories;
drop policy if exists authenticated_update on supplier_categories;
drop policy if exists authenticated_delete on supplier_categories;

create policy authenticated_insert
on supplier_categories for insert
to authenticated
with check (
  exists (
    select 1 from profiles
    where profiles.id = (select auth.uid())
      and profiles.active
      and profiles.role in ('owner', 'manager', 'accountant')
  )
);

create policy authenticated_update
on supplier_categories for update
to authenticated
using (
  exists (
    select 1 from profiles
    where profiles.id = (select auth.uid())
      and profiles.active
      and profiles.role in ('owner', 'manager', 'accountant')
  )
)
with check (
  exists (
    select 1 from profiles
    where profiles.id = (select auth.uid())
      and profiles.active
      and profiles.role in ('owner', 'manager', 'accountant')
  )
);

create policy authenticated_delete
on supplier_categories for delete
to authenticated
using (
  exists (
    select 1 from profiles
    where profiles.id = (select auth.uid())
      and profiles.active
      and profiles.role in ('owner', 'manager', 'accountant')
  )
);

drop policy if exists erp_documents_authenticated_read on storage.objects;
create policy erp_documents_authenticated_read
on storage.objects for select to authenticated
using (bucket_id = 'erp-documents');

drop policy if exists erp_documents_authenticated_insert on storage.objects;
create policy erp_documents_authenticated_insert
on storage.objects for insert to authenticated
with check (bucket_id = 'erp-documents');

drop policy if exists erp_documents_authenticated_update on storage.objects;
create policy erp_documents_authenticated_update
on storage.objects for update to authenticated
using (bucket_id = 'erp-documents')
with check (bucket_id = 'erp-documents');

drop policy if exists erp_documents_authenticated_delete on storage.objects;
create policy erp_documents_authenticated_delete
on storage.objects for delete to authenticated
using (bucket_id = 'erp-documents');

drop policy if exists expense_receipts_authenticated_read on storage.objects;
create policy expense_receipts_authenticated_read
on storage.objects for select to authenticated
using (bucket_id = 'expense-receipts');

drop policy if exists expense_receipts_authenticated_insert on storage.objects;
create policy expense_receipts_authenticated_insert
on storage.objects for insert to authenticated
with check (bucket_id = 'expense-receipts');

drop policy if exists expense_receipts_authenticated_update on storage.objects;
create policy expense_receipts_authenticated_update
on storage.objects for update to authenticated
using (bucket_id = 'expense-receipts')
with check (bucket_id = 'expense-receipts');

drop policy if exists expense_receipts_authenticated_delete on storage.objects;
create policy expense_receipts_authenticated_delete
on storage.objects for delete to authenticated
using (bucket_id = 'expense-receipts');

-- New Supabase projects may include this SECURITY DEFINER helper in public.
-- It is not used by Atlas Maison and must not be callable through the Data API.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
-- Add customer invoice documents without changing existing catering invoices.
alter table atlas.invoices
  add column if not exists client_id uuid references atlas.clients(id),
  add column if not exists invoice_date date not null default current_date,
  add column if not exists due_date date,
  add column if not exists document jsonb,
  add column if not exists created_by uuid references atlas.profiles(id),
  add column if not exists updated_at timestamptz not null default now();

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'invoices_document_object_check' and conrelid = 'atlas.invoices'::regclass) then
    alter table atlas.invoices add constraint invoices_document_object_check
      check (document is null or jsonb_typeof(document) = 'object');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'invoices_due_date_check' and conrelid = 'atlas.invoices'::regclass) then
    alter table atlas.invoices add constraint invoices_due_date_check
      check (due_date is null or due_date >= invoice_date);
  end if;
end $$;
create index if not exists invoices_client_id_idx on atlas.invoices(client_id);
create index if not exists invoices_created_by_idx on atlas.invoices(created_by);

create or replace function atlas.set_invoice_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = clock_timestamp();
  return new;
end;
$$;
drop trigger if exists invoices_updated_at on atlas.invoices;
create trigger invoices_updated_at before update on atlas.invoices
for each row execute function atlas.set_invoice_updated_at();
notify pgrst, 'reload schema';

-- Preserve external identities and billing details for repeatable CSV imports.
alter table atlas.clients
  add column if not exists billing_address text,
  add column if not exists external_source text,
  add column if not exists external_id text,
  add column if not exists import_metadata jsonb;
alter table atlas.invoices
  add column if not exists company_key text check (company_key in ('bakery', 'cafe')),
  add column if not exists balance_due numeric(12,2) check (balance_due >= 0),
  add column if not exists external_source text,
  add column if not exists external_id text,
  add column if not exists source_status text,
  add column if not exists import_metadata jsonb;
create unique index if not exists clients_external_identity_idx on atlas.clients(external_source, external_id);
create unique index if not exists invoices_external_identity_idx on atlas.invoices(external_source, external_id);
notify pgrst, 'reload schema';
