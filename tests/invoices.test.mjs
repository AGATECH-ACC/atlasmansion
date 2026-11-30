import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { PDFDocument } from 'pdf-lib';
const require = createRequire(import.meta.url);
function load(path, aliases = {}) {
  const module = { exports: {} };
  const output = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  vm.runInThisContext(`(function(module, exports, require) { ${output}\n})`)(module, module.exports, name => aliases[name] ?? require(name));
  return module.exports;
}
const invoices = load('lib/onesystem/invoices.ts');
const { invoiceDraftSchema, invoicePayload, invoiceTotals, invoiceStatus, canEditInvoice, savedInvoiceDraft } = invoices;
const draft = () => ({ invoiceRef: 'QA-INVOICE-20261101', clientId: '00000000-0000-4000-8000-000000000001', invoiceDate: '2026-11-01', dueDate: '2026-11-15', document: {
  version: 1, businessName: 'Atlas Maison', businessDetails: 'Sample business address\nKuala Lumpur, Malaysia',
  billTo: { name: 'Sample Customer 陈先生', company: 'Example Company', email: 'sample@example.com', phone: '', address: 'Sample billing address\nKuala Lumpur' },
  items: [{ id: 'a', description: 'Coffee & pastry package 咖啡套餐', quantity: 20, unitPrice: 25.5 }, { id: 'b', description: 'Delivery service', quantity: 1, unitPrice: 35 }],
  discount: 20, notes: 'Sample invoice for verification only.', paymentDetails: 'Please use the invoice number as your payment reference.'
} });

test('totals round each line to cents before discount', () => {
  const totals = invoiceTotals({ items: [{ quantity: 1.5, unitPrice: 0.15 }, { quantity: 3, unitPrice: 0.1 }], discount: 0.05 });
  assert.equal(totals.subtotal, 0.53); assert.equal(totals.total, 0.48);
});
test('save payload retains the customer snapshot, items and exact total', () => {
  const d = draft(); const p = invoicePayload(d);
  assert.equal(p.amount, 525); assert.equal(p.document.billTo.name, 'Sample Customer 陈先生');
  assert.equal(p.document.items.length, 2);
  d.document.billTo.name = 'Changed later';
  assert.equal(p.document.billTo.name, 'Sample Customer 陈先生');
  const reopened = savedInvoiceDraft({ ...p, id: 'saved' });
  assert.equal(reopened.document.items[0].unitPrice, 25.5);
});
test('rejects missing customer, impossible dates and due dates before invoice', () => {
  for (const patch of [{ clientId: '' }, { invoiceDate: '2026-02-30' }, { dueDate: '2026-10-31' }]) assert.equal(invoiceDraftSchema.safeParse({ ...draft(), ...patch }).success, false);
});
test('rejects zero quantity, excess precision, invalid total and empty description', () => {
  for (const patch of [{ quantity: 0 }, { quantity: 1.1234 }, { unitPrice: 1.001 }, { unitPrice: -1 }, { description: ' ' }]) {
    const d = draft(); Object.assign(d.document.items[0], patch);
    assert.equal(invoiceDraftSchema.safeParse(d).success, false);
  }
  const d = draft(); d.document.discount = 545;
  assert.equal(invoiceDraftSchema.safeParse(d).success, false);
});
test('issued, paid and voided invoices cannot be edited', () => {
  for (const [row, status] of [[{status:'draft',issued_at:null,paid_at:null},'Draft'],[{status:'approved',issued_at:'2026-11-01',paid_at:null},'Issued'],[{status:'approved',issued_at:'2026-11-01',paid_at:'2026-11-02'},'Paid'],[{status:'voided',issued_at:'2026-11-01',paid_at:null},'Voided']]) {
    assert.equal(invoiceStatus(row), status); assert.equal(canEditInvoice(row), status === 'Draft');
  }
});
test('legacy catering invoice still renders its original amount', () => {
  const d = savedInvoiceDraft({ id:'legacy', invoice_ref:'JOB-INV', amount:123.45, invoice_date:'2026-11-01', document:null }, 'Legacy customer');
  assert.equal(d.document.billTo.name, 'Legacy customer'); assert.equal(invoiceTotals(d.document).total,123.45);
});
test('PDF embeds Chinese text and paginates long invoices', async () => {
  const { createInvoicePdf } = load('lib/onesystem/invoice-pdf.ts', {'@/lib/onesystem/invoices': invoices});
  const font = new Uint8Array(readFileSync('public/fonts/NotoSansSC-Invoice.ttf'));
  const normal = new Uint8Array(await (await createInvoicePdf(draft(), 'Draft', font)).arrayBuffer());
  assert.equal((await PDFDocument.load(normal)).getPageCount(), 1);
  const long = draft(); long.document.items = Array.from({length:75},(_,i) => ({id:String(i),description:`Package ${i+1} - Catering with drinks and pastries 咖啡套餐`,quantity:2,unitPrice:12.5}));
  const multiple = new Uint8Array(await (await createInvoicePdf(long,'Issued',font)).arrayBuffer());
  assert.ok((await PDFDocument.load(multiple)).getPageCount() >= 4);
  if (process.env.INVOICE_PDF_OUTPUT) {
    writeFileSync('/tmp/atlas-invoice-preview.pdf', normal);
    writeFileSync('/tmp/atlas-invoice-long.pdf', multiple);
  }
});

test('overdue balance uses due date, while drafts and voided invoices are excluded', () => {
  const row = { id:'x',invoice_ref:'X',client_id:'c',invoice_date:'2026-07-01',due_date:'2026-07-10',amount:200,status:'approved',issued_at:null,paid_at:null,balance_due:150 };
  assert.equal(invoiceStatus(row,'2026-07-11'),'Overdue');
  assert.equal(invoiceStatus(row,'2026-07-10'),'Issued');
  assert.equal(invoices.invoiceBalance({...row,status:'draft'}),0);
  assert.equal(invoices.invoiceBalance({...row,status:'voided'}),0);
  assert.equal(invoices.invoiceBalance(row),150);
});
test('summary keeps drafts separate and includes only collected amount for partial balances', () => {
  const base = { id:'x',invoice_ref:'X',client_id:'c',invoice_date:'2026-07-01',due_date:'2026-07-10',status:'approved',issued_at:null,paid_at:null };
  const result = invoices.summarizeInvoices([
    {...base,amount:100,balance_due:0,paid_at:'2026-07-05'},
    {...base,amount:200,balance_due:150},
    {...base,amount:300,balance_due:300,status:'draft'},
    {...base,amount:400,balance_due:400,status:'voided'}
  ]);
  assert.equal(result.total,600); assert.equal(result.paid,150);
  assert.equal(result.outstanding,150); assert.equal(result.drafts,300);
  assert.equal(result.draftCount,1);
});

test('PDF payment amounts distinguish unpaid, paid, partial, draft and voided invoices', () => {
  const { invoicePdfAmounts } = load('lib/onesystem/invoice-pdf.ts', {'@/lib/onesystem/invoices': invoices});
  assert.deepEqual(invoicePdfAmounts(200,'Paid'),{balance:0,paymentMade:200});
  assert.deepEqual(invoicePdfAmounts(200,'Issued'),{balance:200,paymentMade:0});
  assert.deepEqual(invoicePdfAmounts(200,'Overdue',150),{balance:150,paymentMade:50});
  assert.deepEqual(invoicePdfAmounts(200,'Draft',0),{balance:200,paymentMade:0});
  assert.deepEqual(invoicePdfAmounts(200,'Voided',0),{balance:0,paymentMade:0});
});
test('invoice terms and item units survive saving, and issuer bank defaults stay separate', () => {
  const d=draft();d.document.paymentTerms='Due on Receipt';d.document.items[0].unit='pcs';
  const reopened=savedInvoiceDraft({...invoicePayload(d),id:'saved'});
  assert.equal(reopened.document.paymentTerms,'Due on Receipt');
  assert.equal(reopened.document.items[0].unit,'pcs');
  assert.match(invoices.invoiceCompanyDetails('cafe').paymentDetails,/324-807-8136/);
  assert.equal(invoices.invoiceCompanyDetails('bakery').paymentDetails,'');
});

test('invoice reference suggestion continues the existing sequence without reusing gaps', () => {
  assert.deepEqual(invoices.suggestInvoiceReference(['INV-000055','INV-000002','INV-000057','INV-000056']), {previous:'INV-000057',suggested:'INV-000058'});
  assert.deepEqual(invoices.suggestInvoiceReference([]), {previous:null,suggested:'INV-000001'});
  assert.deepEqual(invoices.suggestInvoiceReference(['INV-20261130-ABCD1234','CLIENT-999999','INV-000057']), {previous:'INV-000057',suggested:'INV-000058'});
  assert.equal(invoices.suggestInvoiceReference(['INV-999999']).suggested,'INV-1000000');
  assert.equal(invoices.suggestInvoiceReference(['INV-00000057']).suggested,'INV-00000058');
});
test('new invoice suggests a number but editable custom and saved references remain intact', () => {
  const fresh = invoices.blankInvoice('Atlas Maison',['INV-000057']);
  assert.equal(fresh.invoiceRef,'INV-000058');
  const edited = {...draft(),invoiceRef:'CLIENT-REF-123'};
  assert.equal(invoicePayload(edited).invoice_ref,'CLIENT-REF-123');
  assert.equal(savedInvoiceDraft({...invoicePayload(edited),id:'saved'}).invoiceRef,'CLIENT-REF-123');
});

test('per-item descriptions survive saving and reopening without changing names or totals', () => {
  const d=draft();d.document.items[0].details='Chocolate filling\nPack each piece separately.';
  const payload=invoicePayload(d);const reopened=savedInvoiceDraft({...payload,id:'saved'});
  assert.equal(reopened.document.items[0].details,'Chocolate filling\nPack each piece separately.');
  assert.equal(reopened.document.items[0].description,d.document.items[0].description);
  assert.equal(payload.amount,525);assert.equal(reopened.document.items[1].details,undefined);
  d.document.items[0].details='x'.repeat(2001);assert.equal(invoiceDraftSchema.safeParse(d).success,false);
});
test('long per-item descriptions are included in paginated PDFs', async () => {
  const { createInvoicePdf }=load('lib/onesystem/invoice-pdf.ts',{'@/lib/onesystem/invoices':invoices});
  const font=new Uint8Array(readFileSync('public/fonts/NotoSansSC-Invoice.ttf'));
  const d=draft();d.document.items[0].details='Chocolate filling\nPack each piece separately.\n无坚果';
  const normal=new Uint8Array(await (await createInvoicePdf(d,'Draft',font)).arrayBuffer());
  assert.equal((await PDFDocument.load(normal)).getPageCount(),1);
  if(process.env.INVOICE_DETAILS_OUTPUT) writeFileSync(process.env.INVOICE_DETAILS_OUTPUT,normal);
  d.document.items[0].details=Array.from({length:90},(_,i)=>`Detail line ${i+1}`).join('\n');
  const long=new Uint8Array(await (await createInvoicePdf(d,'Draft',font)).arrayBuffer());
  assert.ok((await PDFDocument.load(long)).getPageCount()>=3);
  if(process.env.INVOICE_DETAILS_OUTPUT) writeFileSync(process.env.INVOICE_DETAILS_OUTPUT.replace('.pdf','-long.pdf'),long);
});
