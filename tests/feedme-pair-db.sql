begin;
select set_config('request.jwt.claim.sub',(select id::text from atlas.profiles where role='owner' and active order by created_at limit 1),true);
set local role authenticated;
do $$
declare
 d jsonb:=jsonb_build_object('date','2099-02-01','total_sales',10,'cash',1,'card',9,'tng',0,'duitnow',0,'other',0,'source_row_number',9);
 p jsonb; product jsonb; daily jsonb; result jsonb; bad jsonb; sale_id uuid; rejected boolean; initial_files int;
begin
 select jsonb_build_object('date','2099-02-01','total_sales',10,'product_lines',jsonb_build_array(jsonb_build_object('rowNumber',9,'name',name,'qty',1,'gross',10,'discount',0,'nett',10,'matchedProductId',id,'matchedProductName',name))) into p from atlas.products where active limit 1;
 product:=jsonb_build_object('merchant','Atlantis Bakehouse','file_name','test-product.xlsx','file_sha256',repeat('a',64),'rows',jsonb_build_array(p));
 daily:=jsonb_build_object('merchant','Atlantis Bakehouse','file_name','test-daily.xlsx','file_sha256',repeat('b',64),'rows',jsonb_build_array(d));
 select count(*) into initial_files from atlas.imported_files;
 rejected:=false;
 begin perform atlas.import_feedme_daily_pair(product,null);
 exception when others then if sqlerrm not like '%Both Product Sales%' then raise; end if; rejected:=true; end;
 if not rejected then raise exception 'FAIL missing Daily Sales accepted'; end if;
 rejected:=false;
 begin perform atlas.import_feedme_daily_pair(null,daily);
 exception when others then if sqlerrm not like '%Both Product Sales%' then raise; end if; rejected:=true; end;
 if not rejected then raise exception 'FAIL missing Product Sales accepted'; end if;
 rejected:=false;
 begin perform atlas.import_feedme_daily_pair(product,jsonb_set(daily,'{rows,0,date}','"2099-02-02"'));
 exception when others then if sqlerrm not like '%same business date%' then raise; end if; rejected:=true; end;
 if not rejected then raise exception 'FAIL different dates accepted'; end if;
 rejected:=false;
 begin perform atlas.import_feedme_daily_pair(product,jsonb_set(daily,'{rows,0,total_sales}','11'));
 exception when others then if sqlerrm not like '%totals must match%' then raise; end if; rejected:=true; end;
 if not rejected then raise exception 'FAIL different totals accepted'; end if;
 -- Product insertion succeeds inside the pair, but invalid Daily Sales rolls back everything.
 rejected:=false;
 begin perform atlas.import_feedme_daily_pair(product,jsonb_set(daily,'{rows,0,cash}','5'));
 exception when others then if sqlerrm not like '%Payment methods%' then raise; end if; rejected:=true; end;
 if not rejected or exists(select 1 from atlas.feedme_daily_sales where date='2099-02-01') or (select count(*) from atlas.imported_files)<>initial_files then raise exception 'FAIL pair rollback'; end if;
 result:=atlas.import_feedme_daily_pair(product,daily);
 sale_id:=(result->>'sale_id')::uuid;
 if (result->>'new_days')::integer<>1 or (select count(*) from atlas.feedme_daily_sales where date='2099-02-01')<>1 or (select count(*) from atlas.feedme_sales_reports where feedme_daily_sale_id=sale_id)<>2 or (select cash from atlas.feedme_daily_sales where id=sale_id)<>1 then raise exception 'FAIL paired record'; end if;
 rejected:=false;
 begin perform atlas.import_feedme_daily_pair(product,daily);
 exception when others then if sqlerrm not like '%already saved%' then raise; end if; rejected:=true; end;
 if not rejected then raise exception 'FAIL duplicate pair accepted'; end if;
 -- Legacy product day: matching lines are reused, no reimport or duplicate revenue.
 p:=p||'{"date":"2099-02-03"}';d:=d||'{"date":"2099-02-03"}';
 result:=atlas_private.import_feedme_report('product','legacy.xlsx',repeat('c',64),'Atlantis Bakehouse',jsonb_build_array(p));
 sale_id:=(result->'sale_ids'->>0)::uuid;
 update atlas.feedme_daily_sales set status='approved',approved_by=auth.uid(),approved_at=now() where id=sale_id;
 product:=jsonb_set(product,'{rows}',jsonb_build_array(p)); daily:=jsonb_set(daily,'{rows}',jsonb_build_array(d));
 rejected:=false;
 begin perform atlas.import_feedme_daily_pair(jsonb_set(product,'{rows,0,product_lines,0,qty}','2'),daily);
 exception when others then if sqlerrm not like '%lines differ%' then raise; end if; rejected:=true; end;
 if not rejected then raise exception 'FAIL different legacy product accepted'; end if;
 result:=atlas.import_feedme_daily_pair(product,daily);
 if (result->>'linked_days')::integer<>1 or (result->>'new_days')::integer<>0 or (select count(*) from atlas.feedme_product_sales_lines where feedme_daily_sale_id=sale_id)<>1 or not exists(select 1 from atlas.feedme_daily_sales where id=sale_id and status='approved' and total_sales=10 and cash=1) then raise exception 'FAIL legacy completion'; end if;
 -- Legacy daily-only day is also completed without overwriting tenders.
 p:=p||'{"date":"2099-02-04"}';d:=d||'{"date":"2099-02-04"}';
 perform atlas_private.import_feedme_report('daily','legacy-daily.xlsx',repeat('d',64),'Atlantis Bakehouse',jsonb_build_array(d));
 product:=jsonb_set(product,'{rows}',jsonb_build_array(p));daily:=jsonb_set(daily,'{rows}',jsonb_build_array(d));
 result:=atlas.import_feedme_daily_pair(product,daily);
 if (result->>'new_days')::integer<>0 or (select count(*) from atlas.feedme_sales_reports where business_date='2099-02-04')<>2 then raise exception 'FAIL daily-only completion'; end if;
end $$;
select 'PASS: two files required; date/total checks; atomic rollback; one daily record; duplicate protection; legacy reconciliation' as result;
rollback;
