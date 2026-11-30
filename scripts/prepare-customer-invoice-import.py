"""Validate contact/invoice exports and prepare an atomic, repeatable SQL import.
Usage: python3 scripts/prepare-customer-invoice-import.py Contacts.csv Invoice.csv /tmp/import.sql
No database credentials are used. Review the summary before executing the generated SQL.
"""
import csv
import hashlib
import json
from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
import sys
import uuid

SOURCE = 'contacts_invoice_csv'

def money(value):
    return Decimal(value or '0').quantize(Decimal('.01'), rounding=ROUND_HALF_UP)

def address(row):
    return '\n'.join(row.get(k, '').strip() for k in ['Billing Attention', 'Billing Address', 'Billing Street2', 'Billing City', 'Billing State', 'Billing Code', 'Billing Country'] if row.get(k, '').strip())

def stable_id(kind, external):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f'atlas:{SOURCE}:{kind}:{external}'))

def read(path):
    with Path(path).open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))

def prepare(contact_path, invoice_path):
    contacts, lines = read(contact_path), read(invoice_path)
    contact_hash = hashlib.sha256(Path(contact_path).read_bytes()).hexdigest()
    invoice_hash = hashlib.sha256(Path(invoice_path).read_bytes()).hexdigest()
    ids = [row['Contact ID'] for row in contacts]
    assert all(ids) and len(ids) == len(set(ids)), 'Missing or duplicate contact IDs'
    customer_rows = []
    for row in contacts:
        assert row['Contact Type'] == 'customer' and row['Currency Code'] == 'MYR', 'Unsupported contact type/currency'
        customer_rows.append(dict(external_id=row['Contact ID'], name=row['Display Name'], company=row['Company Name'],
            phone=row['Phone'] or row['MobilePhone'], email=row['EmailID'], billing_address=address(row),
            metadata=dict(file=Path(contact_path).name, sha256=contact_hash, original={k:v for k,v in row.items() if v})))
    grouped = defaultdict(list)
    for row in lines:
        grouped[row['Invoice ID']].append(row)
    invoices, refs = [], set()
    for external_id, rows in grouped.items():
        first = rows[0]
        ref = first['Invoice Number']
        assert external_id and ref and ref not in refs, f'Duplicate invoice number {ref}'
        refs.add(ref)
        for field in ['Invoice Number', 'Invoice Date', 'Customer ID', 'Customer Name', 'Invoice Status', 'Due Date', 'Total', 'Balance', 'Currency Code', 'SubTotal', 'Entity Discount Amount', 'Shipping Charge']:
            assert len({row[field] for row in rows}) == 1, f'{ref}: conflicting header {field}'
        assert first['Customer ID'] in ids, f'{ref}: missing customer'
        assert first['Invoice Status'] in ['Draft', 'Closed', 'Overdue'], f'{ref}: unsupported status'
        assert first['Currency Code'] == 'MYR' and Decimal(first['Exchange Rate']) == 1, f'{ref}: unsupported currency'
        for row in rows:
            assert not any(money(row[k]) for k in ['Item Tax Amount','Shipping Charge Tax Amount','Adjustment','Round Off','Discount Amount']), f'{ref}: unsupported tax/adjustment'
        invoice_date = date.fromisoformat(first['Invoice Date'])
        due_date = date.fromisoformat(first['Due Date']) if first['Due Date'] else None
        assert not due_date or due_date >= invoice_date, f'{ref}: invalid due date'
        items = []
        for i, row in enumerate(rows):
            qty, price = Decimal(row['Quantity']), money(row['Item Price'])
            assert qty > 0 and price >= 0, f'{ref}: invalid quantity/price'
            description = '\n'.join(v.strip() for v in [row['Item Name'], row['Item Desc']] if v.strip())
            assert 0 < len(description) <= 1000, f'{ref}: invalid description'
            items.append(dict(id=stable_id('item', f'{external_id}:{i}'), description=description, quantity=float(qty), unitPrice=float(price)))
        shipping, discount = money(first['Shipping Charge']), money(first['Entity Discount Amount'])
        if shipping:
            items.append(dict(id=stable_id('shipping',external_id),description='Shipping / delivery charge',quantity=1,unitPrice=float(shipping)))
        calculated = sum((money(Decimal(str(item['quantity'])) * Decimal(str(item['unitPrice']))) for item in items), Decimal(0)) - discount
        total, balance = money(first['Total']), money(first['Balance'])
        assert calculated == total, f'{ref}: total mismatch {calculated} != {total}'
        assert sum((money(row['Item Total']) for row in rows), Decimal(0)) == money(first['SubTotal']), f'{ref}: source subtotal mismatch'
        assert balance in [0,total], f'{ref}: partial payments require separate handling'
        paid = first['Invoice Status'] == 'Closed'
        assert (paid and balance == 0 and first['Last Payment Date']) or (not paid and balance == total), f'{ref}: status/balance mismatch'
        assert 'Atlantis Artos Bakehouse Sdn Bhd' in first['Terms & Conditions'], f'{ref}: issuer needs review'
        contact = next(c for c in contacts if c['Contact ID'] == first['Customer ID'])
        document = dict(version=1,businessName='Atlantis Artos Bakehouse Sdn Bhd',businessDetails='',
            billTo=dict(name=first['Customer Name'],company=contact['Company Name'],email=first['Primary Contact EmailID'] or contact['EmailID'],
                        phone=first['Primary Contact Phone'] or first['Primary Contact Mobile'] or contact['Phone'] or contact['MobilePhone'],address=address(first) or address(contact)),
            items=items,discount=float(discount),notes=first['Notes'],paymentDetails=first['Terms & Conditions'])
        invoices.append(dict(external_id=external_id,invoice_ref=ref,customer_external_id=first['Customer ID'],invoice_date=invoice_date.isoformat(),
            due_date=due_date.isoformat() if due_date else None,amount=float(total),balance_due=float(balance),company_key='cafe',
            status='draft' if first['Invoice Status']=='Draft' else 'approved',source_status=first['Invoice Status'],
            paid_at=first['Last Payment Date']+'T00:00:00+08:00' if paid else None,document=document,
            metadata=dict(file=Path(invoice_path).name,sha256=invoice_hash,original_rows=[{k:v for k,v in row.items() if v} for row in rows])))
    summary = dict(customers=len(customer_rows), invoices=len(invoices), source_item_rows=len(lines),
        status_counts=dict(Counter(x['source_status'] for x in invoices)),
        total=str(sum((Decimal(str(x['amount'])) for x in invoices),Decimal(0))),
        paid=str(sum((Decimal(str(x['amount'])) for x in invoices if x['source_status']=='Closed'),Decimal(0))),
        outstanding=str(sum((Decimal(str(x['balance_due'])) for x in invoices if x['source_status']=='Overdue'),Decimal(0))),
        drafts=str(sum((Decimal(str(x['amount'])) for x in invoices if x['source_status']=='Draft'),Decimal(0))))
    return dict(customers=customer_rows,invoices=invoices), summary

def sql(payload):
    encoded = json.dumps(payload,ensure_ascii=False,separators=(',',':'))
    tag = '$payload_'+hashlib.sha256(encoded.encode()).hexdigest()[:16]+'$'
    assert tag not in encoded and "$import$" not in encoded
    return '''begin;
create temp table imported_customer_map(external_id text primary key, client_id uuid not null) on commit drop;
do $import$
declare data jsonb := TAGJSONTAG::jsonb; r jsonb; client_uuid uuid; matches integer;
begin
  for r in select value from jsonb_array_elements(data->'customers') loop
    select id into client_uuid from atlas.clients where external_source='contacts_invoice_csv' and external_id=r->>'external_id';
    if client_uuid is null then
      select count(*), (array_agg(id))[1] into matches,client_uuid from atlas.clients
        where lower(regexp_replace(trim(name),'\\s+',' ','g'))=lower(regexp_replace(trim(r->>'name'),'\\s+',' ','g'));
      if matches > 1 then raise exception 'Ambiguous customer match: %',r->>'name'; end if;
      if client_uuid is null then
        insert into atlas.clients(name,company,phone,email,source,billing_address,external_source,external_id,import_metadata)
        values(r->>'name',nullif(r->>'company',''),nullif(r->>'phone',''),nullif(r->>'email',''),'csv_import',r->>'billing_address','contacts_invoice_csv',r->>'external_id',r->'metadata') returning id into client_uuid;
      else
        if exists(select 1 from atlas.clients where id=client_uuid and external_id is not null) then raise exception 'Customer has another external identity'; end if;
        update atlas.clients set company=coalesce(nullif(company,''),nullif(r->>'company','')),phone=coalesce(nullif(phone,''),nullif(r->>'phone','')),email=coalesce(nullif(email,''),nullif(r->>'email','')),
          billing_address=coalesce(nullif(billing_address,''),r->>'billing_address'),external_source='contacts_invoice_csv',external_id=r->>'external_id',import_metadata=r->'metadata' where id=client_uuid;
      end if;
    end if;
    insert into imported_customer_map values(r->>'external_id',client_uuid);
  end loop;
  for r in select value from jsonb_array_elements(data->'invoices') loop
    select client_id into strict client_uuid from imported_customer_map where external_id=r->>'customer_external_id';
    insert into atlas.invoices(invoice_ref,client_id,invoice_date,due_date,amount,balance_due,company_key,status,paid_at,document,external_source,external_id,source_status,import_metadata)
    values(r->>'invoice_ref',client_uuid,(r->>'invoice_date')::date,(r->>'due_date')::date,(r->>'amount')::numeric,(r->>'balance_due')::numeric,r->>'company_key',(r->>'status')::atlas.approval_status,(r->>'paid_at')::timestamptz,r->'document','contacts_invoice_csv',r->>'external_id',r->>'source_status',r->'metadata')
    on conflict(external_source,external_id) do nothing;
  end loop;
end $import$;
commit;
select count(*) as imported_invoices, sum(amount) as total, sum(case when paid_at is not null then amount else 0 end) as paid, sum(case when status='approved' and paid_at is null then balance_due else 0 end) as outstanding from atlas.invoices where external_source='contacts_invoice_csv';
'''.replace('TAGJSONTAG',tag+encoded+tag)

if __name__ == '__main__':
    payload,summary=prepare(sys.argv[1],sys.argv[2])
    Path(sys.argv[3]).write_text(sql(payload))
    Path(sys.argv[3]+'.summary.json').write_text(json.dumps(summary,indent=2))
    print(json.dumps(summary,indent=2))
