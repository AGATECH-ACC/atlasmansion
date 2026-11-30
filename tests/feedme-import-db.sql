begin;
-- Run in a transaction and ROLLBACK. Fixtures must never be committed.
select set_config('request.jwt.claim.sub',(select id::text from atlas.profiles where role='owner' and active order by created_at limit 1),true);
set local role authenticated;
do $$
declare
 daily jsonb:=jsonb_build_object('date','2099-01-01','total_sales',10,'cash',1,'card',9,'tng',0,'duitnow',0,'other',0,'source_row_number',9);
 product jsonb; result jsonb; sale_id uuid; files_before int; actor text; rejected boolean;
begin
 select jsonb_build_object('date','2099-01-01','total_sales',10,'product_lines',jsonb_build_array(jsonb_build_object('rowNumber',9,'name',name,'qty',1,'gross',10,'discount',0,'nett',10,'matchedProductId',id,'matchedProductName',name))) into product from atlas.products where active limit 1;
 -- Daily first, then product: one revenue record and original tenders.
 result:=atlas_private.import_feedme_report('daily','test-daily.xlsx',repeat('a',64),'Atlantis Bakehouse',jsonb_build_array(daily));
 sale_id:=(result->'sale_ids'->>0)::uuid;
 perform atlas_private.import_feedme_report('product','test-product.xlsx',repeat('b',64),'Atlantis Bakehouse',jsonb_build_array(product));
 if (select count(*) from atlas.feedme_sales_reports where feedme_daily_sale_id=sale_id)<>2 or (select cash from atlas.feedme_daily_sales where id=sale_id)<>1 or (select count(*) from atlas.feedme_daily_sales where date='2099-01-01')<>1 then raise exception 'FAIL daily-first linkage'; end if;
 -- Product first: no invented cash, then genuine daily payments.
 product:=jsonb_set(product,'{date}','"2099-01-02"');daily:=jsonb_set(daily,'{date}','"2099-01-02"');
 result:=atlas_private.import_feedme_report('product','test-product2.xlsx',repeat('c',64),'Atlantis Bakehouse',jsonb_build_array(product));
 sale_id:=(result->'sale_ids'->>0)::uuid;
 if (select cash from atlas.feedme_daily_sales where id=sale_id)<>0 then raise exception 'FAIL fabricated cash'; end if;
 perform atlas_private.import_feedme_report('daily','test-daily2.xlsx',repeat('d',64),'Atlantis Bakehouse',jsonb_build_array(daily));
 if (select cash from atlas.feedme_daily_sales where id=sale_id)<>1 then raise exception 'FAIL daily payments'; end if;
 select count(*) into files_before from atlas.imported_files;
 -- Duplicate report and mismatched amount must not leave batches/files behind.
 rejected:=false;
 begin perform atlas_private.import_feedme_report('daily','dup.xlsx',repeat('d',64),'Atlantis Bakehouse',jsonb_build_array(daily));
 exception when others then if sqlerrm not like '%already linked%' then raise; end if; rejected:=true; end;
 if not rejected then raise exception 'FAIL duplicate accepted'; end if;
 rejected:=false;
 begin perform atlas_private.import_feedme_report('daily','mismatch.xlsx',repeat('e',64),'Atlantis Bakehouse',jsonb_build_array(daily||'{"total_sales":11,"cash":2}'));
 exception when others then if sqlerrm not like '%differs%' then raise; end if; rejected:=true; end;
 if not rejected then raise exception 'FAIL mismatch accepted'; end if;
 rejected:=false;
 begin perform atlas_private.import_feedme_report('daily','bad-payments.xlsx',repeat('e',64),'Atlantis Bakehouse',jsonb_build_array(daily||'{"date":"2099-01-03","cash":2}'));
 exception when others then if sqlerrm not like '%Payment methods%' then raise; end if; rejected:=true; end;
 if not rejected then raise exception 'FAIL payments accepted'; end if;
 -- Whole-file atomicity: a new first day rolls back when a later day conflicts.
 rejected:=false;
 begin perform atlas_private.import_feedme_report('daily','partial.xlsx',repeat('f',64),'Atlantis Bakehouse',jsonb_build_array(daily||'{"date":"2099-01-04"}',daily));
 exception when others then if sqlerrm not like '%already linked%' then raise; end if; rejected:=true; end;
 if not rejected or exists(select 1 from atlas.feedme_daily_sales where date='2099-01-04') or (select count(*) from atlas.imported_files)<>files_before then raise exception 'FAIL atomic rollback'; end if;
 -- An approved product-first day retains approval when daily payments arrive.
 product:=jsonb_set(product,'{date}','"2099-01-05"');
 result:=atlas_private.import_feedme_report('product','approved-product.xlsx',repeat('1',64),'Atlantis Bakehouse',jsonb_build_array(product));
 sale_id:=(result->'sale_ids'->>0)::uuid;
 update atlas.feedme_daily_sales set status='approved',approved_by=auth.uid(),approved_at=now() where id=sale_id;
 perform atlas_private.import_feedme_report('daily','approved-daily.xlsx',repeat('2',64),'Atlantis Bakehouse',jsonb_build_array(daily||'{"date":"2099-01-05"}'));
 if not exists(select 1 from atlas.feedme_daily_sales where id=sale_id and total_sales=10 and cash=1 and status='approved') then raise exception 'FAIL existing approval preservation'; end if;
 actor:=current_setting('request.jwt.claim.sub');perform set_config('request.jwt.claim.sub','',true);
 rejected:=false;
 begin perform atlas_private.import_feedme_report('daily','no-auth.xlsx',repeat('f',64),'Atlantis Bakehouse',jsonb_build_array(daily));
 exception when others then if sqlerrm not like '%account cannot%' then raise; end if; rejected:=true; end;
 if not rejected then raise exception 'FAIL missing auth accepted'; end if;
 perform set_config('request.jwt.claim.sub',actor,true);
end $$;
select 'PASS: daily-first, product-first, duplicate rejection, total mismatch, payment mismatch, atomic rollback, approval preservation and missing auth' as result;

rollback;
