-- Run against the isolated finance fixture database. No production records.
begin;
insert into atlas.profiles values('00000000-0000-0000-0000-000000000001',true,'owner'),('00000000-0000-0000-0000-000000000002',true,'viewer');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
insert into atlas.companies values('00000000-0000-0000-0000-000000000011','bakery','Atlas'),('00000000-0000-0000-0000-000000000012','cafe','Atlantis');
insert into atlas.outlets values('00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000011','Atlas outlet');
insert into atlas.feedme_daily_sales values('00000000-0000-0000-0000-000000000031','2025-01-10',100,'approved','00000000-0000-0000-0000-000000000021'),('00000000-0000-0000-0000-000000000032','2025-02-10',900,'approved','00000000-0000-0000-0000-000000000021'),('00000000-0000-0000-0000-000000000033','2025-01-11',700,'pending','00000000-0000-0000-0000-000000000021');
insert into atlas.expenses values('00000000-0000-0000-0000-000000000041','2025-01-10','Flour','ingredients',20.05,'approved');
insert into atlas.company_allocations values('00000000-0000-0000-0000-000000000051','expenses','00000000-0000-0000-0000-000000000041','00000000-0000-0000-0000-000000000011',50),('00000000-0000-0000-0000-000000000052','expenses','00000000-0000-0000-0000-000000000041','00000000-0000-0000-0000-000000000012',50);
insert into atlas.invoices(id,invoice_date,invoice_ref,amount,company_key,status,external_source,balance_due) values
('00000000-0000-0000-0000-000000000061','2025-01-12','Standalone',80,'cafe','approved',null,80),
('00000000-0000-0000-0000-000000000062','2025-01-10','Imported duplicate',100,'bakery','approved','csv',0),
('00000000-0000-0000-0000-000000000063','2025-01-10','Draft invoice',9000,'bakery','draft',null,9000);
insert into atlas.catering_jobs values('00000000-0000-0000-0000-000000000071','2025-01-15',now(),'Catering',200,'completed','2024-12-15',100,'2025-01-15',100);
insert into atlas.company_allocations values('00000000-0000-0000-0000-000000000053','catering_jobs','00000000-0000-0000-0000-000000000071','00000000-0000-0000-0000-000000000011',100);
insert into atlas.invoices(id,invoice_date,invoice_ref,amount,company_key,status,catering_job_id) values('00000000-0000-0000-0000-000000000064','2025-01-15','Catering invoice',200,'bakery','approved','00000000-0000-0000-0000-000000000071');
insert into atlas.event_sales(date,type,amount,customer_source) values('2025-01-20','Supply',100.01,'Atlas');
insert into atlas.supplier_bills values('00000000-0000-0000-0000-000000000081','2025-01-10',null,20.05,'approved');
set local role authenticated;
do $$ declare r jsonb; n numeric; begin
 r=atlas.finance_report('2025-01-01','2025-01-31');
 select sum((x->>'amount')::numeric) into n from jsonb_array_elements(r->'lines') x where x->>'account_group'='revenue';
 assert n=480.01, 'Revenue must exclude pending POS/imports/drafts and not duplicate catering';
 select sum((x->>'amount')::numeric) into n from jsonb_array_elements(r->'lines') x where x->>'account_group'='cogs';
 assert n=20.05, 'Split cents must sum to original expense';
 assert (select count(*) from jsonb_array_elements(r->'review') x where x->>'issue' is not null)=3, 'Pending POS, imported invoice and bill require review';
 begin
  insert into atlas.monthly_closes(month_start,status,review_note) values('2025-01-01','approved','Complete ledger review');
  raise exception 'UNEXPECTED close with unresolved issues';
 exception when raise_exception then if sqlerrm like 'UNEXPECTED%' then raise; end if; end;
end $$;
insert into atlas.finance_source_rules(source_table,source_id,treatment,reason) values('invoices','00000000-0000-0000-0000-000000000062','include','Confirmed separate invoice');
do $$ begin
 assert (select sum(amount) from atlas.finance_report_lines where account_group='revenue' and line_date between '2025-01-01' and '2025-01-31')=580.01,'Reconciled standalone import enters revenue';
 assert (select sum(amount) from atlas.finance_report_lines where line_date between '2025-02-01' and '2025-02-28')=900,'Month boundary excludes January';
 assert (select amount from atlas.finance_report_lines where source_table='expenses' and company_key='bakery')=10.03,'First allocation rounds to cents';
 assert (select amount from atlas.finance_report_lines where source_table='expenses' and company_key='cafe')=10.02,'Last allocation takes remainder';
end $$;
delete from atlas.finance_source_rules where source_table='invoices' and source_id='00000000-0000-0000-0000-000000000062';
insert into atlas.finance_source_rules(source_table,source_id,treatment,matched_table,matched_id,reason) values
('invoices','00000000-0000-0000-0000-000000000062','duplicate','feedme_daily_sales','00000000-0000-0000-0000-000000000031','Already recorded in POS'),
('supplier_bills','00000000-0000-0000-0000-000000000081','duplicate','expenses','00000000-0000-0000-0000-000000000041','Same supplier expense');
update atlas.feedme_daily_sales set status='rejected' where id='00000000-0000-0000-0000-000000000033';
insert into atlas.finance_adjustments(date,company_key,account_group,category,amount,reason) values('2025-01-31','bakery','cogs','Closing inventory',-5,'Inventory count valuation');
insert into atlas.monthly_closes(month_start,status,net_profit,review_note) values('2025-01-01','approved',999999,'Reviewed stock, payroll and all costs');
do $$ declare c atlas.monthly_closes%rowtype; begin
 select * into c from atlas.monthly_closes where month_start='2025-01-01';
 assert c.net_profit=464.96,'Server must ignore caller total and use selected month';
 assert c.catering_collected=0,'Company revenues already contain catering; do not add twice';
 assert c.feedme_main+c.feedme_kiosk=480.01,'Combined revenue matches source ledger';
 begin update atlas.expenses set amount=999 where id='00000000-0000-0000-0000-000000000041';raise exception 'UNEXPECTED edit';exception when raise_exception then if sqlerrm like 'UNEXPECTED%' then raise; end if;end;
 begin delete from atlas.monthly_closes where month_start='2025-01-01';raise exception 'UNEXPECTED delete';exception when raise_exception then if sqlerrm like 'UNEXPECTED%' then raise; end if;end;
 begin update atlas.monthly_closes set net_profit=888 where month_start='2025-01-01';raise exception 'UNEXPECTED close edit';exception when raise_exception then if sqlerrm like 'UNEXPECTED%' then raise; end if;end;
end $$;
update atlas.invoices set paid_at=now(),balance_due=0 where id='00000000-0000-0000-0000-000000000061';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$ begin
 begin update atlas.monthly_closes set status='draft',review_note='Reopen for correction' where month_start='2025-01-01';raise exception 'UNEXPECTED viewer reopen';exception when raise_exception then if sqlerrm like 'UNEXPECTED%' then raise; end if;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
update atlas.monthly_closes set status='draft',review_note='Reopen for late utility bill' where month_start='2025-01-01';
do $$ begin
 assert (select count(*) from atlas.finance_close_history)=1,'Prior approved report retained';
 assert (select (snapshot->>'net_profit')::numeric from atlas.finance_close_history)=464.96,'Historical profit is unchanged';
 assert (select (x->>'outstanding_ar')::numeric from atlas.finance_close_history h,jsonb_array_elements(h.snapshot->'report'->'lines') x where x->>'source_id'='00000000-0000-0000-0000-000000000061')=80,'Payment settlement does not rewrite frozen receivables';
end $$;
update atlas.expenses set amount=21.05 where id='00000000-0000-0000-0000-000000000041';
rollback;
