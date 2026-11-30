-- All fixtures and storage metadata are rolled back.
begin;
select set_config('request.jwt.claim.sub',(select id::text from atlas.profiles where role='owner' and active order by created_at limit 1),true);
set local role authenticated;
do $$
declare i uuid=gen_random_uuid(); p uuid=gen_random_uuid(); q uuid=gen_random_uuid(); result jsonb; rejected boolean; today date=(now() at time zone 'Asia/Kuala_Lumpur')::date; inv atlas.invoices; slip text;
begin
 insert into atlas.invoices(id,invoice_ref,amount,status,invoice_date,company_key,balance_due) values(i,'TEST-PAYMENT-'||i,100,'draft',today,'bakery',0);
 rejected=false;
 begin perform atlas.record_invoice_payment(p,i,40,today,'Cash'); exception when others then if sqlerrm not like '%issued unpaid%' then raise; end if; rejected=true; end;
 if not rejected then raise exception 'FAIL: draft accepted payment'; end if;
 update atlas.invoices set status='approved',issued_at=now(),balance_due=100 where id=i;
 result=atlas.record_invoice_payment(p,i,40,today,'Cash','QA-PARTIAL');
 if (result#>>'{invoice,balance_due}')::numeric<>60 or result#>>'{invoice,paid_at}' is not null then raise exception 'FAIL partial balance'; end if;
 result=atlas.record_invoice_payment(p,i,40,today,'Cash','QA-PARTIAL');
 if (select count(*) from atlas.invoice_payments where invoice_id=i)<>1 or (result#>>'{invoice,balance_due}')::numeric<>60 then raise exception 'FAIL idempotent retry'; end if;
 rejected=false;
 begin perform atlas.record_invoice_payment(p,i,41,today,'Cash','QA-PARTIAL'); exception when others then if sqlerrm not like '%already used%' then raise; end if; rejected=true; end;
 if not rejected then raise exception 'FAIL changed retry'; end if;
 foreach result in array array['{"amount":61}'::jsonb,'{"amount":0}','{"amount":-1}','{"amount":0.001}'] loop
  rejected=false;
  begin perform atlas.record_invoice_payment(gen_random_uuid(),i,(result->>'amount')::numeric,today,'Cash'); exception when others then if sqlerrm not like '%remaining balance%' then raise; end if; rejected=true; end;
  if not rejected then raise exception 'FAIL invalid amount'; end if;
 end loop;
 rejected=false;
 begin update atlas.invoices set balance_due=0,paid_at=now() where id=i; exception when others then if sqlerrm not like '%recorded payments%' then raise; end if; rejected=true; end;
 if not rejected then raise exception 'FAIL direct balance tampering'; end if;
 rejected=false;
 begin update atlas.invoices set status='voided' where id=i; exception when others then if sqlerrm not like '%recorded payments%' then raise; end if; rejected=true; end;
 if not rejected then raise exception 'FAIL void paid invoice'; end if;
 rejected=false;
 begin update atlas.invoice_payments set amount=50 where id=p; exception when others then if sqlerrm not like '%cannot be changed%' then raise; end if; rejected=true; end;
 if not rejected then raise exception 'FAIL mutable ledger'; end if;
 rejected=false;
 begin perform atlas.record_invoice_payment(gen_random_uuid(),i,1,today+1,'Cash'); exception when others then if sqlerrm not like '%Payment date%' then raise; end if; rejected=true; end;
 if not rejected then raise exception 'FAIL future payment'; end if;
 rejected=false;
 begin perform atlas.record_invoice_payment(gen_random_uuid(),i,1,today,'Cash','','','fake/path','fake.pdf'); exception when others then if sqlerrm not like '%valid payment slip%' then raise; end if; rejected=true; end;
 if not rejected then raise exception 'FAIL fake slip'; end if;
 result=atlas.record_invoice_payment(q,i,60,today,'Bank transfer','QA-FINAL');
 if (result#>>'{invoice,balance_due}')::numeric<>0 or result#>>'{invoice,paid_at}' is null then raise exception 'FAIL fully paid'; end if;
 slip=auth.uid()::text||'/'||i::text||'/'||p::text||'/fixture.png';
 insert into storage.objects(bucket_id,name,owner_id,metadata) values('invoice-payment-slips',slip,auth.uid()::text,'{"mimetype":"image/png","size":32}');
 update atlas.invoice_payments set slip_path=slip,slip_name='fixture.png' where id=p;
 if not found then raise exception 'FAIL attach slip'; end if;
 -- Storage deletion is only permitted through its API; linked evidence also fails its cleanup policy.
 if not exists(select 1 from atlas.invoice_payments where slip_path=slip) then raise exception 'FAIL evidence link'; end if;
 rejected=false;
 begin update atlas.invoice_payments set slip_path=null,slip_name=null where id=p; exception when others then if sqlerrm not like '%cannot be changed%' then raise; end if; rejected=true; end;
 if not rejected then raise exception 'FAIL removed slip'; end if;
 if (select amount from atlas.invoices where id=i)<>100 or (select sum(amount) from atlas.invoice_payments where invoice_id=i)<>100 then raise exception 'FAIL sales amount changed'; end if;
 if (select sum(amount) from atlas.finance_sources where source_table='invoices' and source_id=i)<>100 then raise exception 'FAIL revenue counted twice'; end if;
 -- Imported opening receipts are not fabricated; preserve the previous settled amount.
 insert into atlas.invoices(id,invoice_ref,amount,status,invoice_date,balance_due) values(gen_random_uuid(),'TEST-OPENING-'||i,100,'approved',today,25) returning * into inv;
 result=atlas.record_invoice_payment(gen_random_uuid(),inv.id,10,today,'Cash');
 if (result#>>'{payment,balance_before}')::numeric<>25 or (result#>>'{invoice,balance_due}')::numeric<>15 then raise exception 'FAIL opening balance'; end if;
end $$;
reset role;
-- Read-only finance users cannot record a payment or directly change an invoice.
update atlas.profiles set role='viewer' where id=auth.uid();
set local role authenticated;
do $$ declare rejected boolean=false; begin
 begin perform atlas.record_invoice_payment(gen_random_uuid(),gen_random_uuid(),1,(now() at time zone 'Asia/Kuala_Lumpur')::date,'Cash');
 exception when others then if sqlerrm not like '%active owner or manager%' then raise; end if; rejected=true; end;
 if not rejected then raise exception 'FAIL read-only payment access'; end if;
 update atlas.invoices set balance_due=0 where invoice_ref like 'TEST-PAYMENT-%';
 if found then raise exception 'FAIL read-only invoice update'; end if;
end $$;
reset role;
select 'PASS: partial/full settlement, idempotency, overpayment, invalid dates, immutable ledger, slip validation, opening balance, no double sales' as result;

rollback;
