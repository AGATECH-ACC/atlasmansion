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
