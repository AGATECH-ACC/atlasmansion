"use client";

import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuLabel, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";

import Link from "next/link";
import { InvoiceRecordDialog } from "@/components/onesystem/invoice-record-dialog";
import { receivedAmount } from "@/lib/onesystem/invoice-payments";
import { InvoicePdfPreview } from "@/components/onesystem/invoice-pdf-preview";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RiAddLine, RiDeleteBinLine, RiDownloadLine, RiFileList3Line, RiEyeLine, RiMore2Line, RiFilePdfLine, RiEditLine, RiSendPlaneLine, RiBankCardLine, RiCloseCircleLine } from "@remixicon/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { FormDialog } from "@/components/onesystem/form-dialog";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { activeClient } from "@/data/onesystem";
import type { Client, Invoice, Product } from "@/lib/db/types";
import { invoiceCompanyDetails, blankInvoice, suggestInvoiceReference, canEditInvoice, invoiceDraftSchema, invoiceMoney, invoicePayload, invoiceStatus, invoiceTotals, invoiceBalance, summarizeInvoices, savedInvoiceDraft, type InvoiceDraft, type InvoiceDocument, type InvoiceItem } from "@/lib/onesystem/invoices";

const invoiceStatusTones = {
  Paid: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  Overdue: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200",
  Issued: "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200",
  Draft: "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
  Pending: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
  Rejected: "border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200",
  Voided: "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
} satisfies Record<ReturnType<typeof invoiceStatus>, string>;

function InvoiceStatusBadge({ invoice }: { invoice: Invoice }) {
  const status = invoiceStatus(invoice);
  return <Badge variant="outline" className={`h-6 gap-1.5 px-2.5 font-medium ${invoiceStatusTones[status]}`}>
    <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />{status}
  </Badge>;
}

const selectClass = "min-h-11 min-w-0 w-full rounded-xl border bg-background px-3 text-sm";
const errorText = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Please try again.";

type JobCustomer = { id: string; client_name: string; client_id: string | null };
async function allRows<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    const result = await query(from, from + 499);
    if (result.error) throw new Error(result.error.message);
    rows.push(...result.data ?? []);
    if (!result.data || result.data.length < 500) return rows;
  }
}

export function InvoiceConsole() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [jobs, setJobs] = useState<JobCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [recordTarget, setRecordTarget] = useState<{ id: string; payment: boolean } | null>(null);
  const [canWrite, setCanWrite] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [monthFilter, setMonthFilter] = useState("all");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [companyFilter, setCompanyFilter] = useState("all");
  const [customerSearch, setCustomerSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [draft, setDraft] = useState<InvoiceDraft | null>(null);
  const [voidTarget, setVoidTarget] = useState<Invoice | null>(null);
  const [newId, setNewId] = useState("");
  const [preview, setPreview] = useState<{ url: string; reference: string; blob: Blob } | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const client = createBrowserSupabaseClient();
      if (!client) throw new Error("The invoice service is not configured.");
      const { data: { session } } = await client.auth.getSession();
      if (!session) throw new Error("Sign in to load invoices.");
      const [invoiceRows, customerRows, productRows, jobRows, access] = await Promise.all([
        allRows<Invoice>((from, to) => client.from("invoices").select("*").order("invoice_date", { ascending: false }).order("invoice_ref", { ascending: false }).order("id").range(from, to)),
        allRows<Client>((from, to) => client.from("clients").select("*").order("name").order("id").range(from, to)),
        allRows<Product>((from, to) => client.from("products").select("*").eq("active", true).order("name").order("id").range(from, to)),
        allRows<JobCustomer>((from, to) => client.from("catering_jobs").select("id,client_name,client_id").order("id").range(from, to)),
        client.from("profiles").select("role,active").eq("id", session.user.id).single()
      ]);
      setCanWrite(!!access.data?.active && ["owner", "manager"].includes(access.data.role));
      setInvoices(invoiceRows); setCustomers(customerRows); setProducts(productRows); setJobs(jobRows);
    } catch (failure) { setError(errorText(failure)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    setCustomerFilter(new URLSearchParams(window.location.search).get("customer") || "all");
    void load();
  }, [load]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  function customerName(invoice: Invoice) {
    const saved = savedInvoiceDraft(invoice);
    if (invoice.document) return saved.document.billTo.name;
    return customers.find(row => row.id === invoice.client_id)?.name
      ?? jobs.find(row => row.id === invoice.catering_job_id)?.client_name ?? "Customer";
  }
  const months = useMemo(() => [...new Set(invoices.map(row => row.invoice_date?.slice(0, 7)).filter(Boolean))].sort().reverse(), [invoices]);
  const filtered = invoices.filter(row => (customerFilter === "all" || row.client_id === customerFilter)
    && (companyFilter === "all" || row.company_key === companyFilter)
    && (statusFilter === "all" || invoiceStatus(row) === statusFilter)
    && (monthFilter === "all" || row.invoice_date?.startsWith(monthFilter))
    && `${row.invoice_ref} ${customerName(row)}`.toLowerCase().includes(search.toLowerCase()));
  const totals = summarizeInvoices(filtered);
  const draftTotals = draft ? invoiceTotals(draft.document) : null;
  const referenceSuggestion = useMemo(() => suggestInvoiceReference(invoices.map(row => row.invoice_ref)), [invoices]);

  function updateDocument(patch: Partial<InvoiceDocument>) {
    setDraft(current => current ? { ...current, document: { ...current.document, ...patch } } : null);
  }
  function updateItem(id: string, patch: Partial<InvoiceItem>) {
    if (draft) updateDocument({ items: draft.document.items.map(item => item.id === id ? { ...item, ...patch } : item) });
  }
  function openCreate() {
    const next = blankInvoice(activeClient.businessName, invoices.map(row => row.invoice_ref));
    const customer = customers.find(row => row.id === customerFilter);
    if (customer) {
      next.clientId = customer.id;
      next.document.billTo = { name: customer.name, company: customer.company ?? "", email: customer.email ?? "", phone: customer.phone ?? "", address: customer.billing_address ?? "" };
    }
    if (companyFilter === "cafe") { next.companyKey = "cafe"; Object.assign(next.document, invoiceCompanyDetails("cafe")); next.dueDate = next.invoiceDate; }
    setEditing(null); setDraft(next); setNewId(crypto.randomUUID());
    setCustomerSearch(""); setError(""); setMessage(""); setFormOpen(true);
  }
  function openEdit(invoice: Invoice) {
    if (!canEditInvoice(invoice)) return;
    const next = savedInvoiceDraft(invoice, customerName(invoice));
    next.clientId ||= jobs.find(job => job.id === invoice.catering_job_id)?.client_id ?? "";
    setEditing(invoice); setDraft(next); setCustomerSearch(""); setError(""); setMessage(""); setFormOpen(true);
  }
  function chooseCustomer(id: string) {
    const customer = customers.find(row => row.id === id);
    if (!customer || !draft) return;
    setDraft({ ...draft, clientId: id, document: { ...draft.document, billTo: {
      name: customer.name, company: customer.company ?? "", email: customer.email ?? "", phone: customer.phone ?? "", address: customer.billing_address ?? ""
    } } });
  }
  function addProduct(id: string) {
    const product = products.find(row => row.id === id);
    if (!product || !draft) return;
    const item = { id: crypto.randomUUID(), description: product.name, details: "", quantity: 1, unitPrice: Number(product.default_price ?? 0) };
    const items = draft.document.items;
    updateDocument({ items: items.length === 1 && !items[0].description && !items[0].details?.trim() && !items[0].unitPrice ? [item] : [...items, item] });
  }

  async function saveDraft() {
    if (!draft || busy) return;
    setError("");
    const validation = invoiceDraftSchema.safeParse(draft);
    if (!validation.success) { setError(validation.error.issues[0].message); return; }
    setBusy(true);
    try {
      const client = createBrowserSupabaseClient();
      if (!client) throw new Error("The invoice service is unavailable.");
      const { data: { session } } = await client.auth.getSession();
      if (!session) throw new Error("Your session expired. Sign in again before saving.");
      const payload = invoicePayload(validation.data);
      const result = editing
        ? await client.from("invoices").update(payload).eq("id", editing.id).eq("updated_at", editing.updated_at).eq("status", "draft").is("issued_at", null).is("paid_at", null).select().maybeSingle()
        : await client.from("invoices").insert({ ...payload, id: newId, status: "draft", created_by: session.user.id }).select().single();
      if (result.error) throw new Error(result.error.code === "23505" ? "This invoice number already exists. Refresh the list or use a different number." : result.error.message);
      if (!result.data) throw new Error("This invoice changed in another window. Close this form, refresh the list and reopen it.");
      setInvoices(rows => [result.data!, ...rows.filter(row => row.id !== result.data!.id)]);
      setFormOpen(false); setDraft(null); setEditing(null); setMessage(`Invoice ${result.data.invoice_ref} saved as a draft.`);
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  async function changeStatus(invoice: Invoice, action: "issue" | "void") {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const client = createBrowserSupabaseClient();
      if (!client) throw new Error("The invoice service is unavailable.");
      const now = new Date().toISOString();
      const patch = action === "issue" ? { status: "approved" as const, issued_at: now, balance_due: Number(invoice.amount) }
        : { status: "voided" as const };
      const result = await client.from("invoices").update(patch).eq("id", invoice.id).eq("updated_at", invoice.updated_at).select().maybeSingle();
      if (result.error) throw new Error(result.error.message);
      if (!result.data) throw new Error("This invoice changed in another window. Refresh the list and try again.");
      setInvoices(rows => rows.map(row => row.id === invoice.id ? result.data! : row));
      setVoidTarget(null);
      setMessage(`Invoice ${invoice.invoice_ref} ${action === "issue" ? "issued" : "voided"}.`);
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  async function showPdf(invoice?: Invoice) {
    if (busy) return;
    let input = invoice ? savedInvoiceDraft(invoice, customerName(invoice)) : draft;
    if (!input) return;
    if (!invoice) {
      const result = invoiceDraftSchema.safeParse(input);
      if (!result.success) { setError(result.error.issues[0].message); return; }
      input = result.data;
    }
    setBusy(true); setError("");
    try {
      const { createInvoicePdf } = await import("@/lib/onesystem/invoice-pdf");
      const blob = await createInvoicePdf(input, invoice ? invoiceStatus(invoice) : "Draft", undefined, { balanceDue: invoice && ["Issued", "Overdue", "Paid"].includes(invoiceStatus(invoice)) ? invoiceBalance(invoice) : undefined });
      setPreview({ url: URL.createObjectURL(blob), reference: input.invoiceRef, blob });
    } catch (failure) { setError(`PDF could not be prepared. ${errorText(failure)}`); }
    finally { setBusy(false); }
  }

  function invoiceActions(invoice: Invoice, detail = false) {
    const editable = canWrite && canEditInvoice(invoice);
    const payable = canWrite && !invoice.catering_job_id && ["Issued", "Overdue"].includes(invoiceStatus(invoice));
    const voidable = canWrite && !["Voided", "Paid"].includes(invoiceStatus(invoice)) && receivedAmount(invoice) === 0;
    if (!detail) return <div className="flex flex-nowrap items-center justify-end gap-1.5" data-testid="invoice-row-actions">
      <Button variant="outline" size="sm" className="h-11 shrink-0 gap-2 rounded-xl bg-background px-3 font-medium hover:border-primary/30 hover:bg-primary/5 hover:text-primary md:h-9" disabled={busy} onClick={() => { setError(""); setRecordTarget({ id: invoice.id, payment: false }); }}><RiEyeLine className="size-4" />View record</Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-11 shrink-0 rounded-xl border border-transparent text-muted-foreground hover:border-border hover:bg-muted/50 data-[state=open]:border-border data-[state=open]:bg-muted/50 md:size-9" aria-label={`Actions for ${invoice.invoice_ref}`} disabled={busy}><RiMore2Line className="size-5" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6} className="w-56 max-w-[calc(100vw-2rem)] bg-popover p-1.5">
          <DropdownMenuLabel className="px-3 py-2 text-xs text-muted-foreground">{invoice.invoice_ref}</DropdownMenuLabel>
          <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => void showPdf(invoice)}><RiFilePdfLine />View PDF</DropdownMenuItem>
          {editable ? <>
            <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => openEdit(invoice)}><RiEditLine />Edit invoice</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => void changeStatus(invoice, "issue")}><RiSendPlaneLine />Issue invoice</DropdownMenuItem>
          </> : null}
          {payable ? <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => { setError(""); setRecordTarget({ id: invoice.id, payment: true }); }}><RiBankCardLine />Record payment</DropdownMenuItem> : null}
          {voidable ? <><DropdownMenuSeparator /><DropdownMenuItem className="min-h-11 cursor-pointer text-destructive focus:text-destructive" onSelect={() => { setError(""); setVoidTarget(invoice); }}><RiCloseCircleLine />Void invoice</DropdownMenuItem></> : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>;
    return <>
      {canWrite && canEditInvoice(invoice) ? <><Button variant="outline" size="sm" disabled={busy} onClick={() => openEdit(invoice)}>Edit</Button><Button size="sm" disabled={busy} onClick={() => void changeStatus(invoice, "issue")}>Issue</Button></> : null}
      {canWrite && !["Voided", "Paid"].includes(invoiceStatus(invoice)) && receivedAmount(invoice) === 0 ? <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setError(""); setVoidTarget(invoice); }}>Void</Button> : null}
    </>;
  }
  const recordInvoice = recordTarget ? invoices.find(row => row.id === recordTarget.id) : null;
  const paidLabel = (invoice: Invoice) => invoice.paid_at ? new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(invoice.paid_at)) : "";

  const feedback = <>{error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}{message ? <p role="status" className="rounded-xl border bg-muted/30 p-3 text-sm">{message}</p> : null}</>;

  return (
    <Card className="rounded-[1.75rem]" data-testid="invoice-console">
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div className="hidden md:block"><CardTitle>Customer invoices</CardTitle><CardDescription className="mt-2">Prepare a draft, review its PDF, then issue it when ready.</CardDescription></div>
        <Button className="ml-auto min-h-11 shrink-0" disabled={loading || busy || !canWrite} onClick={openCreate}><RiAddLine className="size-4" />Create invoice</Button>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="mobile-metrics grid gap-3 sm:grid-cols-3">
          {[{ title: "Draft invoices", value: totals.draftCount }, { title: "Outstanding", value: invoiceMoney(totals.outstanding) }, { title: "Paid invoices", value: invoiceMoney(totals.paid) }].map(metric => <div key={metric.title} className="rounded-2xl bg-muted/40 p-4"><p className="text-sm text-muted-foreground">{metric.title}</p><p className="mt-1 text-2xl font-semibold">{metric.value}</p></div>)}
        </div>
        {!formOpen && !preview && !recordTarget && !voidTarget ? feedback : null}
        <div className="record-filters flex flex-wrap gap-3" role="group" aria-label="Invoice filters; scroll horizontally for more filters on phone">
          <Input aria-label="Search invoices" placeholder="Search invoice or customer" value={search} onChange={event => setSearch(event.target.value)} className="min-h-11 md:w-full" />
          <select aria-label="Filter invoice customer" className={`${selectClass} sm:w-64`} value={customerFilter} onChange={event => setCustomerFilter(event.target.value)}><option value="all">All customers</option>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select>
          <select aria-label="Filter invoice company" className={`${selectClass} sm:w-36`} value={companyFilter} onChange={event => setCompanyFilter(event.target.value)}><option value="all">All companies</option><option value="bakery">Atlas</option><option value="cafe">Atlantis</option></select>
          <select aria-label="Invoice status" className={`${selectClass} sm:w-40`} value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{["Draft", "Issued", "Overdue", "Paid", "Voided", "Pending", "Rejected"].map(status => <option key={status}>{status}</option>)}</select>
          <select aria-label="Invoice month" className={`${selectClass} sm:w-44`} value={monthFilter} onChange={event => setMonthFilter(event.target.value)}><option value="all">All months</option>{months.map(month => <option key={month} value={month}>{new Intl.DateTimeFormat("en-MY", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`))}</option>)}</select>
          <Button variant="outline" disabled={loading || busy} onClick={() => void load()}>Refresh</Button>
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite">{loading ? "Loading invoice records..." : `Showing ${filtered.length} of ${invoices.length} invoices`}</p>
        <div className="grid gap-3 md:hidden" aria-label="Invoice cards">
          {filtered.map(invoice => <article key={invoice.id} aria-label={`Invoice ${invoice.invoice_ref}`} className="grid min-w-0 gap-3 rounded-2xl border bg-background p-3 shadow-sm">
            <div><h3 className="min-w-0 break-words text-sm font-semibold">{customerName(invoice)}</h3><p className="mt-1 text-xs text-muted-foreground">{invoice.invoice_ref}</p></div>
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xl font-semibold tabular-nums">{invoiceMoney(Number(invoice.amount))}</p><InvoiceStatusBadge invoice={invoice} /></div>
            <p className="text-xs text-muted-foreground">Date {invoice.invoice_date}<br />Due {invoice.due_date || "not set"}</p>
            <p className="text-sm text-muted-foreground">Balance due <span className="font-medium text-foreground tabular-nums">{invoiceMoney(invoiceBalance(invoice))}</span></p>
            {invoice.paid_at ? <p className="text-xs text-muted-foreground">Paid on {paidLabel(invoice)}</p> : null}
            <div className="border-t pt-3">{invoiceActions(invoice)}</div>
          </article>)}
          {!filtered.length ? <p className="rounded-xl border p-5 text-sm text-muted-foreground">{loading ? "Loading invoices..." : "No invoices match these filters."}</p> : null}
        </div>
        <div className="hidden overflow-x-auto rounded-2xl border md:block">
          <table className="w-full text-left text-sm"><thead className="bg-muted/40"><tr>{["Invoice", "Customer", "Date / due", "Total", "Balance due", "Status", "Actions"].map(title => <th key={title} className={`whitespace-nowrap p-3 font-medium ${title === "Actions" ? "text-right" : ""}`}>{title}</th>)}</tr></thead>
            <tbody>{filtered.map(invoice => <tr key={invoice.id} className="border-t transition-colors hover:bg-muted/20">
              <td className="whitespace-nowrap p-3 font-medium tabular-nums">{invoice.invoice_ref}</td><td className="p-3">{customerName(invoice)}</td>
              <td className="whitespace-nowrap p-3">{invoice.invoice_date}<div className="text-xs text-muted-foreground">Due {invoice.due_date || "not set"}</div></td>
              <td className="whitespace-nowrap p-3">{invoiceMoney(Number(invoice.amount))}</td><td className="whitespace-nowrap p-3">{invoiceMoney(invoiceBalance(invoice))}</td><td className="p-3"><InvoiceStatusBadge invoice={invoice} />{invoice.source_status ? <p className="mt-1 text-xs text-muted-foreground">Imported: {invoice.source_status}</p> : null}</td>
              <td className="w-px whitespace-nowrap p-3">{invoiceActions(invoice)}</td>
            </tr>)}</tbody>
          </table>
          {!filtered.length ? <div className="grid justify-items-center gap-2 p-10 text-center text-sm text-muted-foreground"><RiFileList3Line className="size-8" /><p>{loading ? "Loading invoices..." : invoices.length ? "No invoices match these filters." : "No invoices yet. Create your first customer invoice."}</p></div> : null}
        </div>
        <p className="text-xs text-muted-foreground">Issuing an invoice saves its final status. Use Download PDF to share a copy with your customer.</p>
      </CardContent>

      <FormDialog open={formOpen && !preview} onClose={() => { if (!busy) { setFormOpen(false); setError(""); } }} closeLabel="Close invoice form" title={editing ? "Edit invoice" : "Create invoice"} description="Select a customer, add items and review the total before saving." widthClassName="max-w-6xl [&_input]:min-h-11 [&_select]:min-h-11 [&_button]:min-h-11 [&_button]:min-w-11 [&_textarea]:text-base">
        {draft && draftTotals ? <div className="grid gap-5">
          {feedback}
          <fieldset disabled={busy} className="grid min-w-0 gap-5 disabled:opacity-60">
            <label className="grid gap-2 text-sm font-medium">Invoice company<select className={selectClass} value={draft.companyKey} onChange={event => setDraft({ ...draft, companyKey: event.target.value as "bakery" | "cafe", dueDate: event.target.value === "cafe" ? draft.invoiceDate : draft.dueDate, document: { ...draft.document, ...invoiceCompanyDetails(event.target.value as "bakery" | "cafe") } })}><option value="bakery">Atlas</option><option value="cafe">Atlantis</option></select></label>
            <div className="grid items-start gap-4 sm:grid-cols-3">
              <div className="grid content-start gap-2">
                <label className="grid gap-2 text-sm font-medium">Invoice number<Input aria-describedby={!editing ? "invoice-reference-suggestion" : undefined} value={draft.invoiceRef} maxLength={80} onChange={event => setDraft({ ...draft, invoiceRef: event.target.value })} /></label>
                {!editing ? <div id="invoice-reference-suggestion" className="grid gap-1 text-xs text-muted-foreground">
                  {referenceSuggestion.previous ? <p>Previous number: <span className="font-medium">{referenceSuggestion.previous}</span></p> : null}
                  <p>Suggested: <span className="font-medium">{referenceSuggestion.suggested}</span>. You can edit this number.</p>
                  {draft.invoiceRef !== referenceSuggestion.suggested ? <Button className="w-fit" size="sm" variant="outline" type="button" onClick={() => setDraft({ ...draft, invoiceRef: referenceSuggestion.suggested })}>Use suggested number</Button> : null}
                </div> : null}
              </div>
              <label className="grid gap-2 text-sm font-medium">Invoice date<Input type="date" value={draft.invoiceDate} onChange={event => setDraft({ ...draft, invoiceDate: event.target.value })} /></label>
              <label className="grid gap-2 text-sm font-medium">Due date<Input type="date" min={draft.invoiceDate} value={draft.dueDate} onChange={event => setDraft({ ...draft, dueDate: event.target.value })} /></label>
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <section className="grid min-w-0 content-start gap-3 rounded-2xl border p-4">
                <h4 className="font-semibold">Bill to</h4>
                <Input aria-label="Find customer" placeholder="Find a customer by name or company" value={customerSearch} onChange={event => setCustomerSearch(event.target.value)} />
                <label className="grid gap-2 text-sm">Customer<select className={selectClass} value={draft.clientId} onChange={event => chooseCustomer(event.target.value)}><option value="">Select a customer</option>{customers.filter(customer => customer.id === draft.clientId || `${customer.name} ${customer.company ?? ""}`.toLowerCase().includes(customerSearch.toLowerCase())).map(customer => <option key={customer.id} value={customer.id}>{customer.name}{customer.company && customer.company !== customer.name ? ` — ${customer.company}` : ""}</option>)}</select></label>
                {!customers.length ? <p className="text-sm text-muted-foreground">Add a customer in <Link className="underline" href="/crm">Customer Directory</Link> first, then refresh this page.</p> : null}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-2 text-sm">Customer name<Input value={draft.document.billTo.name} onChange={event => updateDocument({ billTo: { ...draft.document.billTo, name: event.target.value } })} /></label>
                  <label className="grid gap-2 text-sm">Company<Input value={draft.document.billTo.company} onChange={event => updateDocument({ billTo: { ...draft.document.billTo, company: event.target.value } })} /></label>
                  <label className="grid gap-2 text-sm">Email<Input type="email" value={draft.document.billTo.email} onChange={event => updateDocument({ billTo: { ...draft.document.billTo, email: event.target.value } })} /></label>
                  <label className="grid gap-2 text-sm">Phone<Input value={draft.document.billTo.phone} onChange={event => updateDocument({ billTo: { ...draft.document.billTo, phone: event.target.value } })} /></label>
                </div>
                <label className="grid gap-2 text-sm">Billing address<Textarea rows={2} value={draft.document.billTo.address} onChange={event => updateDocument({ billTo: { ...draft.document.billTo, address: event.target.value } })} /></label>
              </section>
              <section className="grid min-w-0 content-start gap-3 rounded-2xl border p-4">
                <h4 className="font-semibold">From</h4>
                <label className="grid gap-2 text-sm">Payment terms<Input value={draft.document.paymentTerms ?? ""} onChange={event => updateDocument({ paymentTerms: event.target.value })} placeholder="For example, Due on Receipt or Net 30" /></label>
                <label className="grid gap-2 text-sm">Business name<Input value={draft.document.businessName} onChange={event => updateDocument({ businessName: event.target.value })} /></label>
                <label className="grid gap-2 text-sm">Business address and registration details<Textarea rows={3} value={draft.document.businessDetails} onChange={event => updateDocument({ businessDetails: event.target.value })} placeholder="Address, registration number and contact details" /></label>
                <label className="grid gap-2 text-sm">Terms &amp; Conditions / Payment details<Textarea rows={3} value={draft.document.paymentDetails} onChange={event => updateDocument({ paymentDetails: event.target.value })} placeholder="Payment instructions or bank details to show on the invoice" /></label>
              </section>
            </div>
            <section className="grid gap-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><h4 className="font-semibold">Invoice items</h4><div className="flex flex-wrap gap-2"><select aria-label="Add catalog product" value="" onChange={event => addProduct(event.target.value)} className={`${selectClass} sm:w-64`}><option value="">Add from product catalog</option>{products.map(product => <option key={product.id} value={product.id}>{product.name} — {invoiceMoney(Number(product.default_price ?? 0))}</option>)}</select><Button type="button" variant="outline" onClick={() => updateDocument({ items: [...draft.document.items, { id: crypto.randomUUID(), description: "", quantity: 1, unitPrice: 0 }] })}><RiAddLine className="size-4" />Custom item</Button></div></div>
              {draft.document.items.map((item, index) => <div key={item.id} className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/20 p-3 sm:grid-cols-[minmax(0,1fr)_75px_65px_100px_105px_auto] sm:items-start">
                <div className="col-span-2 grid min-w-0 gap-3 sm:col-span-1">
                  <label className="grid gap-2 text-sm">Product / service<Input aria-label={`Item ${index + 1} description`} value={item.description} onChange={event => updateItem(item.id, { description: event.target.value })} /></label>
                  <label className="grid gap-2 text-sm">Description (optional)<Textarea aria-label={`Item ${index + 1} additional description`} rows={2} maxLength={2000} placeholder="Add package details, flavours or special instructions" value={item.details ?? ""} onChange={event => updateItem(item.id, { details: event.target.value })} /></label>
                </div>
                <label className="grid gap-2 text-sm">Quantity<Input aria-label={`Item ${index + 1} quantity`} type="number" min="0.001" step="0.001" value={item.quantity} onChange={event => updateItem(item.id, { quantity: Number(event.target.value) })} /></label>
                <label className="grid gap-2 text-sm">Unit<Input aria-label={`Item ${index + 1} unit`} value={item.unit ?? ""} onChange={event => updateItem(item.id, { unit: event.target.value })} placeholder="pcs" /></label>
                <label className="grid gap-2 text-sm">Unit price (RM)<Input aria-label={`Item ${index + 1} price`} type="number" min="0" step="0.01" value={item.unitPrice} onChange={event => updateItem(item.id, { unitPrice: Number(event.target.value) })} /></label>
                <div className="grid gap-2 text-sm"><span>Amount</span><span className="flex h-9 items-center font-medium">{invoiceMoney(draftTotals.lines[index])}</span></div>
                <Button className="col-start-2 justify-self-end sm:col-start-auto sm:mt-6" type="button" aria-label={`Remove item ${index + 1}`} disabled={draft.document.items.length === 1} variant="ghost" size="icon" onClick={() => updateDocument({ items: draft.document.items.filter(row => row.id !== item.id) })}><RiDeleteBinLine className="size-4" /></Button>
              </div>)}
            </section>
            <div className="grid gap-5 sm:grid-cols-[1fr_280px]">
              <label className="grid content-start gap-2 text-sm">Notes<Textarea rows={4} value={draft.document.notes} onChange={event => updateDocument({ notes: event.target.value })} placeholder="Terms, delivery notes or a message to your customer" /></label>
              <div className="grid gap-3 rounded-2xl bg-muted/40 p-4 text-sm"><div className="flex justify-between"><span>Subtotal</span><span>{invoiceMoney(draftTotals.subtotal)}</span></div><label className="flex items-center justify-between gap-4">Discount (RM)<Input className="w-32" aria-label="Discount amount" type="number" min="0" step="0.01" value={draft.document.discount} onChange={event => updateDocument({ discount: Number(event.target.value) })} /></label><div className="flex justify-between border-t pt-3 text-lg font-semibold"><span>Total</span><span>{invoiceMoney(draftTotals.total)}</span></div></div>
            </div>
          </fieldset>
          <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-background py-3">
            <Button variant="ghost" disabled={busy} onClick={() => { setFormOpen(false); setError(""); }}>Cancel</Button>
            <Button variant="outline" disabled={busy} onClick={() => void showPdf()}>Preview PDF</Button>
            <Button disabled={busy} onClick={() => void saveDraft()}>{busy ? "Working..." : "Save draft"}</Button>
          </div>
        </div> : null}
      </FormDialog>

      {recordInvoice && recordTarget ? <InvoiceRecordDialog key={recordInvoice.id} invoice={recordInvoice} customerName={customerName(recordInvoice)} open={!preview && !formOpen && !voidTarget} startPayment={recordTarget.payment} canWrite={canWrite} onClose={() => setRecordTarget(null)} onUpdated={updated => setInvoices(rows => rows.map(row => row.id === updated.id ? updated : row))} onPdf={() => void showPdf(recordInvoice)} actions={<>{error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}{invoiceActions(recordInvoice, true)}</>} /> : null}

      <FormDialog open={!!voidTarget} onClose={() => { if (!busy) setVoidTarget(null); }} closeLabel="Cancel void" title="Void invoice" description={`Void ${voidTarget?.invoice_ref ?? "this invoice"}? It will remain in the list and no longer count as outstanding.`} widthClassName="max-w-lg">
        {error ? <p role="alert" className="mb-4 text-sm text-red-700">{error}</p> : null}
        <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={() => setVoidTarget(null)}>Cancel</Button><Button disabled={busy} onClick={() => { if (voidTarget) void changeStatus(voidTarget, "void"); }}>{busy ? "Voiding..." : "Void invoice"}</Button></div>
      </FormDialog>

      <FormDialog open={!!preview} onClose={() => setPreview(null)} closeLabel="Close PDF preview" title={`Invoice ${preview?.reference ?? ""}`} description="Review the PDF or download a copy." widthClassName="max-w-6xl">
        {preview ? <div className="grid gap-3">
          <div className="flex justify-end"><Button className="min-h-11 w-full sm:w-auto" asChild><a href={preview.url} download={`${preview.reference.replace(/[^a-zA-Z0-9_-]/g, "-")}.pdf`}><RiDownloadLine className="size-4" />Download PDF</a></Button></div>
          <InvoicePdfPreview blob={preview.blob} reference={preview.reference} />
        </div> : null}
      </FormDialog>
    </Card>
  );
}
