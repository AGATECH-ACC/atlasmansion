"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { invoiceMoney, loadInvoiceSummaries, summarizeInvoices, type InvoiceSummaryRow } from "@/lib/onesystem/invoices";
import { dashboardMonthLabel, type CompanyFilter } from "@/lib/onesystem/company-dashboard-period";

export function CustomerInvoiceOverview({ month, company, onMonthsLoaded }: { month: string; company: CompanyFilter; onMonthsLoaded: (months: string[]) => void }) {
  const [rows, setRows] = useState<InvoiceSummaryRow[]>([]);
  const [customerCount, setCustomerCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const client = createBrowserSupabaseClient();
        if (!client) throw new Error("The invoice service is not configured.");
        const { data: { session } } = await client.auth.getSession();
        if (!session) throw new Error("Sign in to load customers and invoices.");
        const [invoices, customers] = await Promise.all([loadInvoiceSummaries(client), client.from("clients").select("id", {count: "exact", head: true})]);
        if (customers.error) throw new Error(customers.error.message);
        if (!active) return;
        setRows(invoices); setCustomerCount(customers.count ?? 0);
        onMonthsLoaded([...new Set(invoices.map(row => row.invoice_date.slice(0, 7)))]);
      } catch (failure) { if (active) setError(failure instanceof Error ? failure.message : "Customer invoice summary could not be loaded."); }
      finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [onMonthsLoaded]);
  const selected = useMemo(() => rows.filter(row => (month === "all" || row.invoice_date.startsWith(month)) && (company === "combined" || row.company_key === company)), [rows, month, company]);
  const summary = summarizeInvoices(selected);
  const cards = [
    { label: "Invoices", value: String(summary.count), detail: `${invoiceMoney(summary.total)} including drafts` },
    { label: "Paid", value: invoiceMoney(summary.paid), detail: `${summary.paidCount} paid invoices` },
    { label: "Outstanding invoices", value: invoiceMoney(summary.outstanding), detail: `${invoiceMoney(summary.overdue)} overdue · ${summary.overdueCount} invoices` },
    { label: "Draft invoices", value: invoiceMoney(summary.drafts), detail: `${summary.draftCount} drafts · excluded from outstanding` }
  ];
  return <section className="grid gap-5 rounded-[1.75rem] border bg-background p-5 shadow-sm" aria-label="Customer invoice summary">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div><h2 className="text-2xl font-semibold">Customer invoices</h2><p className="mt-1 text-sm text-muted-foreground">{dashboardMonthLabel(month)} · {company === "combined" ? "All companies" : company === "cafe" ? "Atlantis" : "Atlas"} · grouped by invoice date</p></div>
      <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link href="/crm">{customerCount} customers</Link></Button><Button asChild><Link href="/finance/invoices">View invoices</Link></Button></div>
    </div>
    {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p> : loading ? <p role="status">Loading customers and invoices...</p> : <div className="mobile-metrics grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(card => <div className="grid gap-2 rounded-2xl border bg-muted/30 p-4" key={card.label}><p className="text-sm text-muted-foreground">{card.label}</p><p className="text-2xl font-semibold">{card.value}</p><p className="text-xs text-muted-foreground">{card.detail}</p></div>)}</div>}
    <p className="text-xs text-muted-foreground">Customer count covers the full directory. Invoice totals show document/payment activity. Only eligible, reconciled invoices enter the P&L above; linked sales are counted once.</p>
  </section>;
}
