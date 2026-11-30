-- Immutable receipts settle receivables; they never create another sales source.
create table atlas.invoice_payments (
 id uuid primary key,
 invoice_id uuid not null references atlas.invoices(id) on delete restrict,
 amount numeric not null check(amount > 0 and amount=round(amount,2) and amount<=99999999.99),
 payment_date date not null,
 method text not null check(method in ('Bank transfer','DuitNow','Cash','Card','Cheque','Other')),
 reference text not null default '' check(length(reference)<=200),
 notes text not null default '' check(length(notes)<=2000),
 balance_before numeric not null,
 balance_after numeric not null check(balance_after>=0),
 slip_path text unique,
 slip_name text check(length(slip_name)<=255),
 created_by uuid not null references atlas.profiles(id),
 recorded_by_name text not null,
 created_at timestamptz not null default clock_timestamp(),
 check((slip_path is null)=(slip_name is null))
);
create index invoice_payments_invoice_idx on atlas.invoice_payments(invoice_id,created_at);
create index invoice_payments_created_by_idx on atlas.invoice_payments(created_by);
alter table atlas.invoice_payments enable row level security;
revoke all on atlas.invoice_payments from anon,authenticated;
grant select,insert,update on atlas.invoice_payments to authenticated;
create policy payment_read on atlas.invoice_payments for select to authenticated using(atlas.finance_can_read());
create policy payment_insert on atlas.invoice_payments for insert to authenticated with check(atlas.finance_can_write() and created_by=(select auth.uid()));
create policy payment_attach on atlas.invoice_payments for update to authenticated using(atlas.finance_can_write()) with check(atlas.finance_can_write());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('invoice-payment-slips','invoice-payment-slips',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf']);
create policy invoice_slip_read on storage.objects for select to authenticated using(bucket_id='invoice-payment-slips' and atlas.finance_can_read());
create policy invoice_slip_upload on storage.objects for insert to authenticated with check(
 bucket_id='invoice-payment-slips' and atlas.finance_can_write()
 and (storage.foldername(name))[1]=(select auth.uid())::text
 and exists(select 1 from atlas.invoices i where i.id::text=(storage.foldername(name))[2]));
-- Failed uploads may be removed, but attached payment evidence is retained.
create policy invoice_slip_cleanup on storage.objects for delete to authenticated using(
 bucket_id='invoice-payment-slips' and atlas.finance_can_write()
 and (storage.foldername(name))[1]=(select auth.uid())::text
 and not exists(select 1 from atlas.invoice_payments p where p.slip_path=name));

create function atlas.validate_invoice_payment() returns trigger language plpgsql security invoker set search_path='' as $$
declare inv atlas.invoices; outstanding numeric;
begin
 if not atlas.finance_can_write() then raise exception 'Only an active owner or manager can record payments.'; end if;
 perform pg_advisory_xact_lock(628431);
 if tg_op='UPDATE' then
  if (to_jsonb(new)-array['slip_path','slip_name']) is distinct from (to_jsonb(old)-array['slip_path','slip_name']) or old.slip_path is not null or new.slip_path is null then
   raise exception 'Payment records cannot be changed. Only a missing payment slip can be attached.';
  end if;
 else
  select * into inv from atlas.invoices where id=new.invoice_id for update;
  if not found then raise exception 'Invoice not found.'; end if;
  if inv.catering_job_id is not null then raise exception 'Record payment through the linked catering job to keep its payment milestones in sync.'; end if;
  if inv.status<>'approved' or inv.paid_at is not null then raise exception 'Payments can only be recorded against an issued unpaid invoice.'; end if;
  if new.payment_date<inv.invoice_date or new.payment_date>(now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Payment date must be between the invoice date and today.'; end if;
  outstanding=coalesce(inv.balance_due,inv.amount);
  if new.amount is null or new.amount<=0 or new.amount<>round(new.amount,2) or new.amount>outstanding then raise exception 'Payment must be greater than zero and cannot exceed the remaining balance; use two decimal places.'; end if;
  new.balance_before=outstanding; new.balance_after=outstanding-new.amount;
  new.created_by=auth.uid();
  select full_name into new.recorded_by_name from atlas.profiles where id=auth.uid();
  new.created_at=clock_timestamp();
 end if;
 if new.slip_path is not null then
  if new.slip_name is null or length(btrim(new.slip_name))=0
    or split_part(new.slip_path,'/',1)<>auth.uid()::text
    or split_part(new.slip_path,'/',2)<>new.invoice_id::text
    or split_part(new.slip_path,'/',3)<>new.id::text
    or not exists(select 1 from storage.objects where bucket_id='invoice-payment-slips' and name=new.slip_path)
  then raise exception 'Upload a valid payment slip for this payment first.'; end if;
 end if;
 return new;
end $$;
create trigger validate_invoice_payment before insert or update on atlas.invoice_payments for each row execute function atlas.validate_invoice_payment();

create function atlas.settle_invoice_payment() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 update atlas.invoices set balance_due=new.balance_after,
 paid_at=case when new.balance_after=0 then ((select max(payment_date) from atlas.invoice_payments where invoice_id=new.invoice_id)::timestamp at time zone 'Asia/Kuala_Lumpur') else null end
 where id=new.invoice_id;
 return new;
end $$;
create trigger settle_invoice_payment after insert on atlas.invoice_payments for each row execute function atlas.settle_invoice_payment();

create function atlas.guard_invoice_payment_balance() returns trigger language plpgsql security invoker set search_path='' as $$
declare expected numeric; final_date date;
begin
 perform pg_advisory_xact_lock(628431);
 select p.balance_after into expected from atlas.invoice_payments p where p.invoice_id=old.id order by p.created_at desc,p.id desc limit 1;
 if found then
  select max(payment_date) into final_date from atlas.invoice_payments where invoice_id=old.id;
  if new.amount is distinct from old.amount or new.status is distinct from old.status
   or new.invoice_date is distinct from old.invoice_date or new.client_id is distinct from old.client_id
   or new.catering_job_id is distinct from old.catering_job_id or new.document is distinct from old.document
   or new.balance_due is distinct from expected
   or new.paid_at is distinct from (case when expected=0 then final_date::timestamp at time zone 'Asia/Kuala_Lumpur' else null end)
  then raise exception 'This invoice has recorded payments. Its total, customer, status and payment balance cannot be changed directly.'; end if;
 end if;
 return new;
end $$;
create trigger invoice_payment_balance before update on atlas.invoices for each row execute function atlas.guard_invoice_payment_balance();

-- Client-generated receipt ID makes retrying a failed network response safe.
create function atlas.record_invoice_payment(p_id uuid,p_invoice_id uuid,p_amount numeric,p_payment_date date,p_method text,p_reference text default '',p_notes text default '',p_slip_path text default null,p_slip_name text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved atlas.invoice_payments; inv atlas.invoices;
begin
 if not atlas.finance_can_write() then raise exception 'Only an active owner or manager can record payments.'; end if;
 perform pg_advisory_xact_lock(628431);
 select * into saved from atlas.invoice_payments where id=p_id;
 if found then
  if saved.invoice_id is distinct from p_invoice_id or saved.amount is distinct from p_amount or saved.payment_date is distinct from p_payment_date
    or saved.method is distinct from p_method or saved.reference is distinct from p_reference or saved.notes is distinct from p_notes
    or saved.slip_path is distinct from p_slip_path or saved.slip_name is distinct from p_slip_name or saved.created_by is distinct from auth.uid()
  then raise exception 'This payment reference was already used. Refresh the invoice before recording another payment.'; end if;
 else
  insert into atlas.invoice_payments(id,invoice_id,amount,payment_date,method,reference,notes,slip_path,slip_name)
  values(p_id,p_invoice_id,p_amount,p_payment_date,p_method,p_reference,p_notes,p_slip_path,p_slip_name) returning * into saved;
 end if;
 select * into inv from atlas.invoices where id=p_invoice_id;
 return jsonb_build_object('payment',to_jsonb(saved),'invoice',to_jsonb(inv));
end $$;
revoke all on function atlas.validate_invoice_payment(),atlas.settle_invoice_payment(),atlas.guard_invoice_payment_balance(),atlas.record_invoice_payment(uuid,uuid,numeric,date,text,text,text,text,text) from public,anon;
grant execute on function atlas.validate_invoice_payment(),atlas.settle_invoice_payment(),atlas.guard_invoice_payment_balance(),atlas.record_invoice_payment(uuid,uuid,numeric,date,text,text,text,text,text) to authenticated;
notify pgrst,'reload schema';
-- Match the finance module's existing owner/manager write permissions.
create policy invoice_finance_insert on atlas.invoices as restrictive for insert to authenticated with check(atlas.finance_can_write());
create policy invoice_finance_update on atlas.invoices as restrictive for update to authenticated using(atlas.finance_can_write()) with check(atlas.finance_can_write());
create policy invoice_finance_delete on atlas.invoices as restrictive for delete to authenticated using(atlas.finance_can_write());
