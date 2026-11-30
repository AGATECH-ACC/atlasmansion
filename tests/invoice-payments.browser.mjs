import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const base=process.env.TEST_BASE??'http://127.0.0.1:3001';
if(!process.env.TEST_PASSWORD) throw new Error('Provide TEST_PASSWORD for test login');
mkdirSync('output/invoice-payments',{recursive:true});
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let invoice={id:'00112233-4455-4677-8899-aabbccddeeff',invoice_ref:'QA-PAYMENT-PREVIEW',amount:100,status:'approved',balance_due:100,invoice_date:today,due_date:today,company_key:'bakery',client_id:null,catering_job_id:null,issued_at:new Date().toISOString(),paid_at:null,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),created_by:null,pdf_url:null,document:{version:1,businessName:'Atlas Maison',businessDetails:'',billTo:{name:'Payment Test Customer',company:'',email:'',phone:'',address:'Sample address'},items:[{id:'item',description:'Sample product',details:'Line description',quantity:2,unitPrice:50}],discount:0,notes:'Preview fixture only',paymentDetails:''}};
let payments=[],rpcCount=0,uploadCount=0,firstReceiptId;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nZ0AAAAASUVORK5CYII=','base64');
// Intercept ALL mutations for these endpoints. No invoice, payment or file is written to production.
await page.route('**/rest/v1/invoices*',async r=>{if(r.request().method()==='HEAD')return r.fulfill({status:200,headers:{'content-range':'0-0/1'},body:''});assert.equal(r.request().method(),'GET');await r.fulfill({json:r.request().url().includes('id=eq.')?invoice:[invoice]});});
await page.route('**/rest/v1/invoice_payments*',async r=>{
 const url=new URL(r.request().url());const id=url.searchParams.get('id')?.replace('eq.','');
 if(r.request().method()==='PATCH'){
  const data=r.request().postDataJSON();payments=payments.map(p=>p.id===id?{...p,...data}:p);return r.fulfill({json:payments.find(p=>p.id===id)});
 }
 assert.equal(r.request().method(),'GET');await r.fulfill({json:id?(payments.find(p=>p.id===id)??null):payments});
});
await page.route('**/rest/v1/rpc/record_invoice_payment',async r=>{
 rpcCount++; const p=r.request().postDataJSON();
 if(rpcCount===1){firstReceiptId=p.p_id;return r.abort('failed');}
 if(rpcCount===2)assert.equal(p.p_id,firstReceiptId,'Retry must keep its receipt ID');
 assert.equal(p.p_invoice_id,invoice.id);assert.ok(p.p_amount<=invoice.balance_due);
 let saved=payments.find(row=>row.id===p.p_id);
 if(!saved){saved={id:p.p_id,invoice_id:invoice.id,amount:p.p_amount,payment_date:p.p_payment_date,method:p.p_method,reference:p.p_reference,notes:p.p_notes,balance_before:invoice.balance_due,balance_after:invoice.balance_due-p.p_amount,slip_path:p.p_slip_path??null,slip_name:p.p_slip_name??null,created_by:'test-user',recorded_by_name:'Test operator',created_at:new Date().toISOString()};payments=[saved,...payments];invoice={...invoice,balance_due:saved.balance_after,paid_at:saved.balance_after===0?new Date().toISOString():null};}
 // Lost response after commit on final payment: client must recover via ID, not create another receipt.
 if(p.p_amount===60) return r.abort('failed');
 await r.fulfill({json:{invoice,payment:saved}});
});
await page.route('**/storage/v1/object/**',async r=>{
 assert.ok(r.request().url().includes('invoice-payment-slips'));
 if(r.request().method()==='POST'){uploadCount++;return r.fulfill({json:{Key:'fixture',Id:'fixture'}});}
 if(r.request().method()==='GET')return r.fulfill({contentType:'image/png',body:png});
 throw new Error('Unexpected storage mutation');
});
try{
 await page.goto(base+'/login');await page.getByLabel('Email address',{exact:true}).fill(process.env.TEST_EMAIL??'tanchishiong000@gmail.com');await page.getByLabel('Password',{exact:true}).fill(process.env.TEST_PASSWORD);await page.getByRole('button',{name:'Continue to workspace'}).click();await page.waitForURL('**/company-dashboard');await page.goto(base+'/finance/invoices');
 await page.getByRole('button',{name:'View record',exact:true}).filter({visible:true}).click();
 const dialog=page.getByRole('dialog');await dialog.getByText('No payments recorded yet.',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Record payment',exact:true}).click();
 const amount=page.getByLabel('Amount received (RM)',{exact:true});const save=page.getByRole('button',{name:'Save payment',exact:true});
 await amount.fill('101');await save.click();await dialog.getByRole('alert').filter({hasText:'cannot exceed'}).waitFor();assert.equal(rpcCount,0);
 await amount.fill('40.001');await save.click();await dialog.getByRole('alert').filter({hasText:'two decimal'}).waitFor();assert.equal(rpcCount,0);
 await amount.fill('40');await page.getByLabel('Payment reference (optional)',{exact:true}).fill('TRANSFER-001');
 await page.getByLabel('Payment slip (optional)',{exact:true}).setInputFiles({name:'slip.txt',mimeType:'text/plain',buffer:Buffer.from('invalid')});
 await save.click();await dialog.getByRole('alert').filter({hasText:'Choose a JPG'}).waitFor();assert.equal(uploadCount,0);
 await page.getByLabel('Payment slip (optional)',{exact:true}).setInputFiles({name:'bank-slip.png',mimeType:'image/png',buffer:png});
 for(const width of [320,393,1440]){await page.setViewportSize({width,height:width===1440?1000:852});await amount.scrollIntoViewIfNeeded();const dim=await dialog.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));assert.ok(dim.scroll<=dim.width+1,`Overflow ${width}`);await page.screenshot({path:`output/invoice-payments/${base.includes('127.')?'local':'live'}-form-${width}.png`});}
 await save.click();
 await dialog.getByRole('button',{name:'Retry payment',exact:true}).waitFor();
 assert.equal(await amount.isDisabled(),true);
 assert.equal(await dialog.getByRole('button',{name:'Void',exact:true}).count(),0);
 await page.getByRole('button',{name:'Close invoice record'}).click();
 await dialog.getByRole('alert').filter({hasText:'Use Retry payment'}).waitFor();
 await dialog.getByRole('button',{name:'Retry payment',exact:true}).click();
 await dialog.getByRole('status').filter({hasText:'Payment of RM 40.00 recorded'}).waitFor();assert.equal(invoice.balance_due,60);assert.equal(payments.length,1);assert.equal(uploadCount,1);
 await dialog.getByRole('button',{name:'View payment slip'}).click();await page.getByRole('img',{name:'Payment slip',exact:true}).waitFor();assert.equal(await page.getByRole('link',{name:'Download slip'}).count(),1);await page.getByRole('button',{name:'Close payment slip'}).click();
 await dialog.getByRole('button',{name:'View PDF',exact:true}).click();await page.getByRole('img',{name:/PDF page 1/}).waitFor();await page.getByRole('button',{name:'Close PDF preview'}).click();
 await page.getByRole('button',{name:'Close invoice record'}).click();
 await page.setViewportSize({width:393,height:852});await page.getByRole('button',{name:'View record',exact:true}).filter({visible:true}).click();
 await dialog.getByText('TRANSFER-001',{exact:false}).waitFor();
 await dialog.getByRole('button',{name:'Record payment',exact:true}).click();assert.equal(await amount.inputValue(),'60.00');
 await save.click();await dialog.getByRole('status').filter({hasText:'Payment is saved'}).waitFor();assert.equal(payments.length,2);assert.equal(invoice.balance_due,0);assert.equal(rpcCount,3);
 assert.equal(await dialog.getByRole('button',{name:'Record payment',exact:true}).count(),0);
 await dialog.getByLabel('Attach payment slip',{exact:true}).setInputFiles({name:'final-slip.png',mimeType:'image/png',buffer:png});await dialog.getByRole('status').filter({hasText:'Payment slip attached'}).waitFor();assert.equal(uploadCount,2);assert.ok(payments.every(p=>p.slip_path));
 for(const width of [320,393,1440]){await page.setViewportSize({width,height:width===1440?1000:852});await dialog.getByRole('heading',{name:'Payment history'}).scrollIntoViewIfNeeded();const dim=await dialog.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));assert.ok(dim.scroll<=dim.width+1);await page.screenshot({path:`output/invoice-payments/${base.includes('127.')?'local':'live'}-history-${width}.png`});}
 await page.unrouteAll({behavior:'wait'});
 await page.goto(base+'/finance/invoices');
 await page.getByRole('button',{name:'View record',exact:true}).filter({visible:true}).first().click();
 await page.getByRole('dialog').getByRole('button',{name:'Refresh payment history'}).waitFor();
 await page.getByText('Loading payment history...',{exact:true}).waitFor({state:'hidden'});
 assert.equal(await page.getByRole('dialog').getByRole('alert').count(),0,'Real database record/history read failed');
 assert.deepEqual(errors,[]);console.log(JSON.stringify({base,widths:[320,393,1440],partialAndFullPayment:true,slipUploadPreviewDownload:true,attachLater:true,lostResponseRecovery:true,actualBusinessWrites:0,actualStorageWrites:0,realDatabaseRead:true}));
}finally{await browser.close();}
