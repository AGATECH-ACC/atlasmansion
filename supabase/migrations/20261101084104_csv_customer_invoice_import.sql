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
