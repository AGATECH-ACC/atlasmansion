"use client";

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Invoice, InvoicePayment } from '@/lib/db/types';
import { createBrowserSupabaseClient } from '@/lib/supabase/browser';
import { invoiceBalance, invoiceMoney, invoiceStatus, invoiceTotals, savedInvoiceDraft } from '@/lib/onesystem/invoices';
import { openingReceivedAmount, paymentMethods, paymentSchema, paymentSlipBucket, paymentSlipError, paymentToday, receivedAmount } from '@/lib/onesystem/invoice-payments';
import { FormDialog } from '@/components/onesystem/form-dialog';
import { InvoicePdfPreview } from '@/components/onesystem/invoice-pdf-preview';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

type Props = { invoice: Invoice; customerName: string; open: boolean; startPayment: boolean; canWrite: boolean; onClose: () => void; onUpdated: (invoice: Invoice) => void; onPdf: () => void; actions: React.ReactNode };
type PaymentRequest = { p_id: string; p_invoice_id: string; p_amount: number; p_payment_date: string; p_method: string; p_reference: string; p_notes: string; p_slip_path?: string; p_slip_name?: string };
const inputClass = 'min-h-11';
const errorText = (e: unknown) => e instanceof Error ? e.message : 'The request failed. Please try again.';

export function InvoiceRecordDialog({ invoice, customerName, open, startPayment, canWrite, onClose, onUpdated, onPdf, actions }: Props) {
  const [payments, setPayments] = useState<InvoicePayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [formOpen, setFormOpen] = useState(startPayment);
  const [amount, setAmount] = useState(invoiceBalance(invoice).toFixed(2));
  const [date, setDate] = useState(paymentToday());
  const [method, setMethod] = useState<string>('Bank transfer');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [retryRequest, setRetryRequest] = useState<PaymentRequest | null>(null);
  const [slip, setSlip] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const pending = useRef(false);
  const paymentForm = useRef<HTMLFormElement>(null);
  const receiptId = useRef(crypto.randomUUID());
  const uploaded = useRef<{ path: string; name: string } | null>(null);
  const updateRef = useRef(onUpdated); updateRef.current = onUpdated;

  const load = useCallback(async () => {
    const client = createBrowserSupabaseClient(); if (!client) return;
    setLoading(true); setError('');
    try {
      const [record, history] = await Promise.all([
        client.from('invoices').select('*').eq('id', invoice.id).single(),
        (async () => {
          const rows: InvoicePayment[] = [];
          for (let from = 0; ; from += 500) {
            const page = await client.from('invoice_payments').select('*').eq('invoice_id', invoice.id).order('created_at', { ascending: false }).order('id').range(from, from + 499);
            if (page.error) return { data: rows, error: page.error };
            rows.push(...page.data);
            if (page.data.length < 500) return { data: rows, error: null };
          }
        })()
      ]);
      if (record.error) throw new Error(record.error.message);
      if (history.error) throw new Error(history.error.message);
      setPayments(history.data); updateRef.current(record.data);
    } catch (e) { setError(errorText(e)); }
    finally { setLoading(false); }
  }, [invoice.id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!formOpen || loading) return;
    const frame = requestAnimationFrame(() => paymentForm.current?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [formOpen, loading]);
  useEffect(() => () => { if (slip) URL.revokeObjectURL(slip.url); }, [slip]);
  const document = savedInvoiceDraft(invoice, customerName).document;
  const totals = invoiceTotals(document);
  const balance = invoiceBalance(invoice);
  const canPay = canWrite && ['Issued', 'Overdue'].includes(invoiceStatus(invoice)) && balance > 0 && !invoice.catering_job_id;
  const opening = openingReceivedAmount(invoice, payments);

  function beginPayment() {
    receiptId.current = crypto.randomUUID(); uploaded.current = null;
    setRetryRequest(null); setAmount(balance.toFixed(2)); setDate(paymentToday()); setMethod('Bank transfer');
    setReference(''); setNotes(''); setFile(null); setError(''); setNotice(''); setFormOpen(true);
  }
  async function uploadSlip(file: File, id: string) {
    const validation = paymentSlipError(file); if (validation) throw new Error(validation);
    const client = createBrowserSupabaseClient(); if (!client) throw new Error('Storage is unavailable.');
    const { data: { session } } = await client.auth.getSession();
    if (!session) throw new Error('Sign in again before uploading a payment slip.');
    const suffix = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
    const path = `${session.user.id}/${invoice.id}/${id}/${crypto.randomUUID()}.${suffix}`;
    const { error } = await client.storage.from(paymentSlipBucket).upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw new Error(`Payment slip upload failed: ${error.message}`);
    return { path, name: file.name };
  }
  async function savePayment(event: React.FormEvent) {
    event.preventDefault(); if (pending.current) return;
    setError(''); setNotice('');
    const parsed = paymentSchema.safeParse({ amount, date, method, reference, notes });
    if (!retryRequest) {
      if (!parsed.success) { setError(parsed.error.issues[0].message); return; }
      if (Math.round(parsed.data.amount * 100) > Math.round(balance * 100)) { setError('Payment cannot exceed the remaining balance.'); return; }
      if (parsed.data.date < invoice.invoice_date || parsed.data.date > paymentToday()) { setError('Payment date must be between the invoice date and today.'); return; }
      if (file && paymentSlipError(file)) { setError(paymentSlipError(file)); return; }
    }
    const client = createBrowserSupabaseClient(); if (!client) return;
    pending.current = true; setBusy(true);
    let request = retryRequest;
    let definitelyRejected = false;
    try {
      if (!request && parsed.success) {
        if (file && !uploaded.current) uploaded.current = await uploadSlip(file, receiptId.current);
        request = { p_id: receiptId.current, p_invoice_id: invoice.id, p_amount: parsed.data.amount, p_payment_date: parsed.data.date, p_method: parsed.data.method, p_reference: parsed.data.reference, p_notes: parsed.data.notes,
          ...(uploaded.current ? { p_slip_path: uploaded.current.path, p_slip_name: uploaded.current.name } : {}) };
      }
      if (!request) return;
      // Keep the same immutable request after a network error: retry cannot charge twice.
      setRetryRequest(request);
      const result = await client.rpc('record_invoice_payment', request);
      if (result.error) { definitelyRejected = result.status >= 400 && result.status < 500; throw new Error(result.error.message); }
      const saved = result.data as unknown as { invoice: Invoice; payment: InvoicePayment };
      updateRef.current(saved.invoice); setPayments(rows => [saved.payment, ...rows.filter(row => row.id !== saved.payment.id)]);
      setFormOpen(false); setRetryRequest(null); setFile(null); uploaded.current = null;
      setNotice(`Payment of ${invoiceMoney(Number(saved.payment.amount))} recorded. Remaining balance: ${invoiceMoney(invoiceBalance(saved.invoice))}.`);
    } catch (e) {
      // A response can be lost after commit. Resolve against the receipt ID before allowing another payment.
      if (request) {
        const check = await client.from('invoice_payments').select('*').eq('id', request.p_id).maybeSingle();
        if (check.data) { await load(); setFormOpen(false); setRetryRequest(null); setFile(null); uploaded.current = null; setNotice('Payment is saved. The invoice and payment history have been refreshed.'); return; }
        if (!check.error && definitelyRejected) {
          setRetryRequest(null);
          if (uploaded.current) { await client.storage.from(paymentSlipBucket).remove([uploaded.current.path]); uploaded.current = null; }
        }
      }
      setError(errorText(e));
    } finally { pending.current = false; setBusy(false); }
  }
  async function attachSlip(payment: InvoicePayment, file: File) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const client = createBrowserSupabaseClient(); if (!client) return;
      const upload = await uploadSlip(file, payment.id);
      const result = await client.from('invoice_payments').update({ slip_path: upload.path, slip_name: upload.name }).eq('id', payment.id).is('slip_path', null).select().maybeSingle();
      if (result.error || !result.data) throw new Error(result.error?.message ?? 'A slip was already attached. Refresh the payment history.');
      setPayments(rows => rows.map(row => row.id === payment.id ? result.data! : row)); setNotice('Payment slip attached.');
    } catch (e) { setError(errorText(e)); }
    finally { pending.current = false; setBusy(false); }
  }
  async function viewSlip(payment: InvoicePayment) {
    if (!payment.slip_path || pending.current) return;
    pending.current = true; setBusy(true); setError('');
    try {
      const client = createBrowserSupabaseClient(); if (!client) return;
      const { data, error } = await client.storage.from(paymentSlipBucket).download(payment.slip_path);
      if (error) throw new Error(error.message);
      setSlip({ blob: data, url: URL.createObjectURL(data), name: payment.slip_name || 'Payment slip' });
    } catch (e) { setError(`Could not open the payment slip. ${errorText(e)}`); }
    finally { pending.current = false; setBusy(false); }
  }

  return <>
    <FormDialog open={open && !slip} onClose={() => { if (!busy && !retryRequest) onClose(); else if (retryRequest) setError("Use Retry payment to confirm whether this payment was saved before closing."); }} closeLabel="Close invoice record" title={invoice.invoice_ref} description={`${customerName} · ${invoiceStatus(invoice)}`} widthClassName="max-w-4xl [&_button]:min-h-11">
      <div className="grid min-w-0 gap-5">
        {error && (!formOpen || (!canPay && !retryRequest)) ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        {notice ? <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p> : null}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[['Invoice total', Number(invoice.amount)], ['Received', receivedAmount(invoice)], ['Balance due', balance]].map(([label, value]) => <div key={String(label)} className="min-w-0 rounded-2xl border bg-muted/30 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 break-words text-lg font-semibold tabular-nums">{invoiceMoney(Number(value))}</p></div>)}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <section className="min-w-0 rounded-2xl border p-4"><h3 className="font-semibold">Bill to</h3><p className="mt-2 break-words text-sm">{document.billTo.name}</p><p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{[document.billTo.company !== document.billTo.name ? document.billTo.company : '', document.billTo.address, document.billTo.email, document.billTo.phone].filter(Boolean).join('\n')}</p></section>
          <dl className="grid content-start gap-2 rounded-2xl border p-4 text-sm">{[['Company',invoice.company_key === 'cafe' ? 'Atlantis' : 'Atlas'],['Invoice date',invoice.invoice_date],['Due date',invoice.due_date || 'Not set'],['Payment terms',document.paymentTerms || 'Not specified']].map(([label,value]) => <div key={label} className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-right">{value}</dd></div>)}</dl>
        </div>
        <section className="grid gap-3"><h3 className="font-semibold">Invoice items</h3>
          {document.items.map((item, i) => <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-xl border p-3 text-sm"><div><p className="break-words font-medium">{item.description}</p>{item.details ? <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{item.details}</p> : null}<p className="mt-2 text-xs text-muted-foreground">{item.quantity} {item.unit || 'pcs'} × {invoiceMoney(item.unitPrice)}</p></div><p className="font-medium tabular-nums">{invoiceMoney(totals.lines[i])}</p></div>)}
          {document.discount > 0 ? <p className="text-right text-sm">Discount: {invoiceMoney(document.discount)}</p> : null}
          {document.notes ? <p className="whitespace-pre-wrap break-words rounded-xl bg-muted/30 p-3 text-sm">{document.notes}</p> : null}
        </section>
        <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy || !!retryRequest} onClick={onPdf}>View PDF</Button>{!busy && !retryRequest ? actions : null}</div>
        <section className="grid min-w-0 gap-3 border-t pt-5" aria-label="Invoice payments">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Payment history</h3>{canPay && !formOpen ? <Button disabled={busy || loading} onClick={beginPayment}>Record payment</Button> : null}</div>
          {invoice.catering_job_id ? <p className="text-sm text-muted-foreground">Payments for this invoice are managed through its <Link className="underline" href="/catering">catering job</Link>.</p> : null}
          {loading ? <p role="status" className="text-sm">Loading payment history...</p> : <>
            {opening > 0 ? <div className="rounded-xl border border-dashed p-3 text-sm"><p className="font-medium">Previously recorded received amount · {invoiceMoney(opening)}</p><p className="mt-1 text-muted-foreground">Carried forward from the existing invoice. Individual payment dates and slips were not recorded here.</p></div> : null}
            {!payments.length && !opening ? <p className="text-sm text-muted-foreground">No payments recorded yet.</p> : null}
            {payments.map(payment => <article key={payment.id} className="grid min-w-0 gap-2 rounded-2xl border bg-card p-4" aria-label={`Payment ${payment.id}`}>
              <div className="flex flex-wrap justify-between gap-2"><p className="text-lg font-semibold tabular-nums">{invoiceMoney(Number(payment.amount))}</p><p className="text-sm">{payment.payment_date} · {payment.method}</p></div>
              {payment.reference ? <p className="break-words text-sm">Reference: {payment.reference}</p> : null}
              {payment.notes ? <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{payment.notes}</p> : null}
              <p className="text-xs text-muted-foreground">Recorded by {payment.recorded_by_name} · {new Intl.DateTimeFormat('en-MY',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kuala_Lumpur'}).format(new Date(payment.created_at))}</p>
              <p className="text-xs text-muted-foreground">Balance after payment: {invoiceMoney(Number(payment.balance_after))}</p>
              {payment.slip_path ? <Button className="w-fit max-w-full" variant="outline" disabled={busy} onClick={() => void viewSlip(payment)}>View payment slip</Button> : canWrite ? <label className="grid min-w-0 gap-2 text-sm">Attach payment slip<Input className="h-auto min-h-11 py-2" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} onChange={e => { const f=e.target.files?.[0]; e.target.value=''; if(f) void attachSlip(payment,f); }} /></label> : <p className="text-xs text-muted-foreground">No payment slip attached.</p>}
            </article>)}
          </>}
          <Button className="w-fit" variant="outline" disabled={busy || !!retryRequest} onClick={() => void load()}>Refresh payment history</Button>
          {formOpen && (canPay || !!retryRequest) ? <form ref={paymentForm} onSubmit={savePayment} className="grid scroll-mt-32 gap-4 rounded-2xl border bg-muted/20 p-4" aria-label="Record invoice payment" noValidate>
            <div><h4 className="font-semibold">Record payment received</h4><p className="mt-1 text-sm text-muted-foreground">Enter the amount actually received. Partial payments keep the remaining balance outstanding.</p></div>
            <fieldset disabled={busy || !!retryRequest || loading} className="grid min-w-0 gap-4 sm:grid-cols-2">
              <label className="grid gap-2 text-sm">Amount received (RM)<Input className={inputClass} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} required /></label>
              <label className="grid gap-2 text-sm">Payment date<Input className={inputClass} type="date" min={invoice.invoice_date} max={paymentToday()} value={date} onChange={e => setDate(e.target.value)} required /></label>
              <label className="grid gap-2 text-sm">Payment method<select className="min-h-11 min-w-0 rounded-xl border bg-background px-3" value={method} onChange={e => setMethod(e.target.value)}>{paymentMethods.map(m => <option key={m}>{m}</option>)}</select></label>
              <label className="grid gap-2 text-sm">Payment reference (optional)<Input className={inputClass} value={reference} maxLength={200} onChange={e => setReference(e.target.value)} placeholder="Bank or transaction reference" /></label>
              <label className="grid gap-2 text-sm sm:col-span-2">Payment notes (optional)<Textarea value={notes} maxLength={2000} onChange={e => setNotes(e.target.value)} /></label>
              <label className="grid min-w-0 gap-2 text-sm sm:col-span-2">Payment slip (optional)<Input aria-label="Payment slip (optional)" className="h-auto min-h-11 py-2" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={!!uploaded.current} onChange={e => { setFile(e.target.files?.[0] ?? null); setError(''); }} /><span className="text-xs text-muted-foreground">JPG, PNG, WebP or PDF, up to 10 MB. You can attach it later.</span></label>
            </fieldset>
            {retryRequest ? <p className="text-sm text-muted-foreground">Retry this same payment to confirm whether it was saved. Its reference prevents a duplicate payment.</p> : null}
            {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
            <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={busy || !!retryRequest} onClick={() => { setFormOpen(false); setError(''); void load(); }}>Cancel</Button><Button type="submit" disabled={busy || loading}>{busy ? 'Saving payment...' : retryRequest ? 'Retry payment' : 'Save payment'}</Button></div>
          </form> : null}
        </section>
      </div>
    </FormDialog>
    <FormDialog open={!!slip} onClose={() => setSlip(null)} closeLabel="Close payment slip" title="Payment slip" description={slip?.name} widthClassName="max-w-4xl">
      {slip ? <div className="grid gap-4"><Button asChild className="min-h-11 justify-self-end"><a href={slip.url} download={slip.name}>Download slip</a></Button>{slip.blob.type === 'application/pdf' ? <InvoicePdfPreview blob={slip.blob} reference="Payment slip" /> : <img src={slip.url} alt="Payment slip" className="mx-auto max-h-[65dvh] max-w-full rounded-xl object-contain" />}</div> : null}
    </FormDialog>
  </>;
}
