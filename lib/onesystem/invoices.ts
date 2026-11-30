import { z } from "zod";
import type { Invoice, Json } from "@/lib/db/types";

const moneyNumber = z.number().finite().min(0).max(99_999_999.99);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.").refine(value => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Enter a valid date.");

export const invoiceDocumentSchema = z.object({
  version: z.literal(1),
  businessName: z.string().trim().min(1, "Enter the business name.").max(200),
  businessDetails: z.string().max(2000),
  paymentTerms: z.string().max(120).optional(),
  billTo: z.object({
    name: z.string().trim().min(1, "Select a customer.").max(200),
    company: z.string().max(200), email: z.string().max(200), phone: z.string().max(80), address: z.string().max(2000)
  }),
  items: z.array(z.object({
    id: z.string().min(1),
    description: z.string().trim().min(1, "Enter a description for every item.").max(1000),
    details: z.string().trim().max(2000, "Use up to 2,000 characters for an item description.").optional(),
    unit: z.string().trim().max(30).optional(),
    quantity: z.number().finite().positive("Quantity must be greater than zero.").max(100_000).refine(n => Math.abs(n * 1000 - Math.round(n * 1000)) < 0.00001, "Use up to 3 decimal places for quantity."),
    unitPrice: moneyNumber.refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001, "Use up to 2 decimal places for prices.")
  })).min(1, "Add at least one item.").max(200, "Use up to 200 invoice items."),
  discount: moneyNumber.refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001, "Use up to 2 decimal places for discount."),
  notes: z.string().max(4000), paymentDetails: z.string().max(2000)
});
export type InvoiceDocument = z.infer<typeof invoiceDocumentSchema>;
export type InvoiceItem = InvoiceDocument["items"][number];

export function invoiceTotals(document: Pick<InvoiceDocument, "items" | "discount">) {
  const lines = document.items.map(item => Math.round(item.quantity * Math.round(item.unitPrice * 100)));
  const subtotalCents = lines.reduce((sum, amount) => sum + amount, 0);
  const discountCents = Math.round(document.discount * 100);
  return { lines: lines.map(n => n / 100), subtotal: subtotalCents / 100, discount: discountCents / 100, total: (subtotalCents - discountCents) / 100 };
}

export const invoiceDraftSchema = z.object({
  companyKey: z.enum(["bakery", "cafe"]).default("bakery"),
  invoiceRef: z.string().trim().min(1, "Enter an invoice number.").max(80).regex(/^[A-Za-z0-9/_-]+$/, "Invoice numbers can contain letters, numbers, /, _ and - only."),
  clientId: z.string().uuid("Select a saved customer."),
  invoiceDate: date,
  dueDate: z.union([date, z.literal("")]),
  document: invoiceDocumentSchema
}).superRefine((draft, context) => {
  const totals = invoiceTotals(draft.document);
  if (draft.dueDate && draft.dueDate < draft.invoiceDate) context.addIssue({ code: "custom", message: "Due date cannot be before the invoice date.", path: ["dueDate"] });
  if (totals.total <= 0) context.addIssue({ code: "custom", message: "Invoice total must be greater than zero after discount.", path: ["document", "discount"] });
  if (totals.subtotal > 99_999_999.99) context.addIssue({ code: "custom", message: "Invoice total is too large.", path: ["document", "items"] });
});
export type InvoiceDraft = z.infer<typeof invoiceDraftSchema>;

export function invoicePayload(input: InvoiceDraft) {
  const draft = invoiceDraftSchema.parse(input);
  return {
    invoice_ref: draft.invoiceRef, client_id: draft.clientId, company_key: draft.companyKey,
    balance_due: invoiceTotals(draft.document).total,
    invoice_date: draft.invoiceDate, due_date: draft.dueDate || null,
    document: draft.document as unknown as Json, amount: invoiceTotals(draft.document).total
  };
}

export function invoiceStatus(invoice: Pick<Invoice, "status" | "issued_at" | "paid_at"> & { due_date?: string | null }, today = malaysiaToday()) {
  if (invoice.status === "voided") return "Voided";
  if (invoice.paid_at) return "Paid";
  if (invoice.issued_at || invoice.status === "approved") return invoice.due_date && invoice.due_date < today ? "Overdue" : "Issued";
  if (invoice.status === "pending") return "Pending";
  if (invoice.status === "rejected") return "Rejected";
  return "Draft";
}

export function canEditInvoice(invoice: Pick<Invoice, "status" | "issued_at" | "paid_at">) {
  return invoice.status === "draft" && !invoice.issued_at && !invoice.paid_at;
}

export function invoiceMoney(amount: number) {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR", minimumFractionDigits: 2 }).format(amount);
}

export function malaysiaToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

// Issuer defaults transcribed from the user-supplied Atlantis invoice.
// Never apply Atlantis banking details to an Atlas invoice.
export function invoiceCompanyDetails(company: "bakery" | "cafe") {
  return company === "cafe" ? {
    businessName: "Atlantis Artos Bakehouse Sdn Bhd",
    businessDetails: "105, Jalan Trus\nJohor Bahru Johor 80000\nMalaysia\ntheatlasmaisonm@gmail.com",
    paymentTerms: "Due on Receipt",
    notes: "Thanks for your business.",
    paymentDetails: "1. 100% of deposit to reserves your date and orders is required.\n2. All products and services sold and/or agreed above are fully non-refundable.\n3. Payment made payable to\n    Atlantis Artos Bakehouse Sdn Bhd\n    324-807-8136 Public Bank Berhad"
  } : { businessName: "Atlas Maison", businessDetails: "", paymentTerms: "", notes: "", paymentDetails: "" };
}

// Continue the existing INV-number series across both companies. Custom references
// and the old date/UUID format do not belong to that series. Include voided drafts
// too so a previously used number is never suggested again.
export function suggestInvoiceReference(references: readonly string[]) {
  let highest = BigInt(0);
  let width = 6;
  let previous: string | null = null;
  for (const reference of references) {
    const match = reference.trim().match(/^INV-(\d+)$/i);
    if (!match) continue;
    const value = BigInt(match[1]);
    if (value > highest || (value === highest && (!previous || match[1].length > width))) {
      highest = value;
      width = Math.max(6, match[1].length);
      previous = reference.trim();
    }
  }
  return { previous, suggested: `INV-${String(highest + BigInt(1)).padStart(width, "0")}` };
}

export function blankInvoice(businessName: string, references: readonly string[] = []): InvoiceDraft {
  return {
    invoiceRef: suggestInvoiceReference(references).suggested,
    companyKey: "bakery", clientId: "", invoiceDate: malaysiaToday(), dueDate: "",
    document: { version: 1, businessName, businessDetails: "", billTo: { name: "", company: "", email: "", phone: "", address: "" },
      items: [{ id: crypto.randomUUID(), description: "", quantity: 1, unitPrice: 0 }], discount: 0, notes: "", paymentDetails: "" }
  };
}

export function savedInvoiceDraft(invoice: Invoice, customerName = "Customer"): InvoiceDraft {
  const result = invoiceDocumentSchema.safeParse(invoice.document);
  const document = result.success ? result.data : {
    version: 1 as const, businessName: "Atlas Maison", businessDetails: "",
    billTo: { name: customerName, company: "", email: "", phone: "", address: "" },
    items: [{ id: invoice.id, description: "Catering services", quantity: 1, unitPrice: Number(invoice.amount) }],
    discount: 0, notes: "", paymentDetails: ""
  };
  return { companyKey: invoice.company_key ?? "bakery", invoiceRef: invoice.invoice_ref, clientId: invoice.client_id ?? "", invoiceDate: invoice.invoice_date, dueDate: invoice.due_date ?? "", document };
}


export type InvoiceSummaryRow = Pick<Invoice, "id" | "invoice_ref" | "client_id" | "invoice_date" | "due_date" | "amount" | "status" | "issued_at" | "paid_at" | "company_key" | "balance_due">;
export const invoiceSummaryColumns = "id,invoice_ref,client_id,invoice_date,due_date,amount,status,issued_at,paid_at,company_key,balance_due";

export function invoiceBalance(invoice: InvoiceSummaryRow) {
  const status = invoiceStatus(invoice);
  return status === "Issued" || status === "Overdue" ? Number(invoice.balance_due ?? invoice.amount) : 0;
}

export function summarizeInvoices(rows: InvoiceSummaryRow[]) {
  const result = { count: rows.length, total: 0, paid: 0, outstanding: 0, overdue: 0, drafts: 0, draftCount: 0, paidCount: 0, overdueCount: 0 };
  for (const row of rows) {
    const status = invoiceStatus(row), cents = Math.round(Number(row.amount) * 100), balance = Math.round(invoiceBalance(row) * 100);
    if (["Voided", "Rejected"].includes(status)) continue;
    result.total += cents;
    if (status === "Draft") { result.drafts += cents; result.draftCount++; }
    if (status === "Paid") { result.paid += cents; result.paidCount++; }
    if (["Issued", "Overdue"].includes(status)) { result.outstanding += balance; result.paid += cents - balance; }
    if (status === "Overdue") { result.overdue += balance; result.overdueCount++; }
  }
  for (const key of ["total", "paid", "outstanding", "overdue", "drafts"] as const) result[key] /= 100;
  return result;
}

export async function loadInvoiceSummaries(client: NonNullable<ReturnType<typeof import("@/lib/supabase/browser").createBrowserSupabaseClient>>) {
  const rows: InvoiceSummaryRow[] = [];
  for (let from = 0; ; from += 500) {
    const result = await client.from("invoices").select(invoiceSummaryColumns).order("id").range(from, from + 499);
    if (result.error) throw new Error(result.error.message);
    rows.push(...result.data ?? []);
    if (!result.data || result.data.length < 500) return rows;
  }
}
