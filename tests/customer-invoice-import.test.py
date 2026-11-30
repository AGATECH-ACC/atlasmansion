import importlib.util
import csv
import tempfile
import unittest
from pathlib import Path

spec=importlib.util.spec_from_file_location('importer','scripts/prepare-customer-invoice-import.py')
importer=importlib.util.module_from_spec(spec)
spec.loader.exec_module(importer)

class ImportTests(unittest.TestCase):
    def fixture(self, directory):
        contact={'Contact ID':'12345678901234567','Contact Type':'customer','Currency Code':'MYR','Display Name':'Sample Customer','Company Name':'Example','Phone':'','MobilePhone':'','EmailID':''}
        invoice={k:'' for k in ['Billing Address','Billing Street2','Billing City','Billing State','Billing Code','Billing Country','Billing Attention','Item Tax Amount','Shipping Charge Tax Amount','Adjustment','Round Off','Discount Amount','Primary Contact EmailID','Primary Contact Phone','Primary Contact Mobile','Item Desc','Notes']}
        invoice.update({'Invoice ID':'99999999999999999','Invoice Number':'INV-EXAMPLE','Invoice Date':'2026-10-01','Customer ID':contact['Contact ID'],'Customer Name':contact['Display Name'],'Invoice Status':'Overdue','Due Date':'2026-10-01','Currency Code':'MYR','Exchange Rate':'1','Total':'204','Balance':'204','SubTotal':'180','Entity Discount Amount':'20','Shipping Charge':'24','Item Name':'Package','Quantity':'2','Item Price':'100','Item Total':'180','Last Payment Date':'','Terms & Conditions':'Payable to Atlantis Artos Bakehouse Sdn Bhd'})
        for name,rows in [('contacts.csv',[contact]),('invoices.csv',[invoice])]:
            with (Path(directory)/name).open('w',newline='') as f:
                writer=csv.DictWriter(f,fieldnames=rows[0].keys());writer.writeheader();writer.writerows(rows)
        return invoice
    def test_shipping_discount_identity_and_metadata_are_preserved(self):
        with tempfile.TemporaryDirectory() as d:
            self.fixture(d)
            payload,summary=importer.prepare(Path(d)/'contacts.csv',Path(d)/'invoices.csv')
            row=payload['invoices'][0]
            self.assertEqual(row['amount'],204)
            self.assertEqual(row['document']['discount'],20)
            self.assertEqual(row['document']['items'][-1]['unitPrice'],24)
            self.assertEqual(row['customer_external_id'],'12345678901234567')
            self.assertEqual(row['metadata']['original_rows'][0]['Item Total'],'180')
            self.assertEqual(summary['outstanding'],'204.0')
    def test_mismatch_aborts_instead_of_adjusting_financial_data(self):
        with tempfile.TemporaryDirectory() as d:
            row=self.fixture(d);row['Total']='999';row['Balance']='999'
            with (Path(d)/'invoices.csv').open('w',newline='') as f:
                writer=csv.DictWriter(f,fieldnames=row.keys());writer.writeheader();writer.writerow(row)
            with self.assertRaisesRegex(AssertionError,'total mismatch'):
                importer.prepare(Path(d)/'contacts.csv',Path(d)/'invoices.csv')
    def test_two_lines_become_one_invoice(self):
        with tempfile.TemporaryDirectory() as d:
            row=self.fixture(d)
            row.update({'Total':'424','Balance':'424','SubTotal':'400','Entity Discount Amount':'0','Item Total':'200'})
            with (Path(d)/'invoices.csv').open('w',newline='') as f:
                writer=csv.DictWriter(f,fieldnames=row.keys());writer.writeheader();writer.writerows([row,row])
            payload,summary=importer.prepare(Path(d)/'contacts.csv',Path(d)/'invoices.csv')
            self.assertEqual(len(payload['invoices']),1)
            self.assertEqual(len(payload['invoices'][0]['document']['items']),3)
            self.assertEqual(summary['source_item_rows'],2)

if __name__=='__main__':unittest.main()
