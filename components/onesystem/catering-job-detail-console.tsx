"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  RiArrowLeftLine,
  RiBankCardLine,
  RiCloseCircleLine,
  RiEditLine,
  RiFileList3Line,
  RiSave3Line,
  RiTruckLine
} from "@remixicon/react";

import { FormDialog } from "@/components/onesystem/form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { money } from "@/data/onesystem";
import { defaultCompanyAllocations } from "@/lib/onesystem/company-allocation";
import {
  CATERING_ROUTE,
  type PipelineStatus,
  type SalesJob,
  SALES_SOURCE_TABLES,
  jobStatusLabel,
  loadLocalSales,
  makeSalesId,
  numberValue,
  outstanding,
  publishSalesRouteSummaries,
  saveLocalSales,
  statusClass,
  statusOptions
} from "@/components/onesystem/sales-pipeline-console";
import {
  getSupabaseSession,
  logSupabaseErpRecordAction,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";

type CateringJobDetailConsoleProps = {
  jobRef: string;
};

function fallbackJob(jobRef: string): SalesJob {
  return {
    id: makeSalesId(),
    jobRef,
    client: "New catering client",
    eventDate: "2026-06-14",
    eventType: "Corporate",
    totalAmount: 0,
    depositAmount: 0,
    depositPaid: false,
    balanceAmount: 0,
    balancePaid: false,
    status: "enquiry",
    invoiceIssued: false,
    deliveryStatus: "pending",
    quotationRef: `${jobRef}-QUOTE`,
    quotationStatus: "draft",
    quotationDiscount: 0,
    companyAllocations: defaultCompanyAllocations,
    notes: "",
    updatedAt: new Date().toISOString()
  };
}

function saveJobIntoRows(job: SalesJob) {
  const rows = loadLocalSales();
  const nextRows = rows.some((row) => row.jobRef === job.jobRef || row.id === job.id)
    ? rows.map((row) => (row.jobRef === job.jobRef || row.id === job.id ? job : row))
    : [job, ...rows];

  saveLocalSales(nextRows);
  return { nextRows, record: publishSalesRouteSummaries(nextRows) };
}

function Field({
  label,
  children
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function CateringJobDetailConsole({ jobRef }: CateringJobDetailConsoleProps) {
  const decodedJobRef = decodeURIComponent(jobRef);
  const [job, setJob] = useState<SalesJob>(() => fallbackJob(decodedJobRef));
  const [formOpen, setFormOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase catering job sync ready" : "Local catering job active");

  useEffect(() => {
    const rows = loadLocalSales();
    const existing = rows.find((row) => row.jobRef === decodedJobRef);
    const activeJob = existing ?? fallbackJob(decodedJobRef);

    setJob(activeJob);
    publishSalesRouteSummaries(existing ? rows : [activeJob, ...rows]);
  }, [decodedJobRef]);

  const paymentRows = useMemo(() => [
    {
      milestone: "Deposit",
      amount: job.depositAmount,
      status: job.depositPaid ? "Paid" : "Due",
      action: job.depositPaid ? "Locked in AR" : "Collect deposit"
    },
    {
      milestone: "Balance",
      amount: job.balanceAmount,
      status: job.balancePaid ? "Paid" : "Due",
      action: job.balancePaid ? "Close receivable" : "Collect balance"
    }
  ], [job]);

  const checklist = useMemo(() => [
    { step: "Quotation", status: job.status === "enquiry" ? "Draft" : "Prepared" },
    { step: "Production requirement", status: ["production", "delivered", "completed"].includes(job.status) ? "Sent" : "Pending" },
    { step: "Delivery task", status: job.deliveryStatus },
    { step: "Invoice", status: job.invoiceIssued ? "Issued" : "Not issued" }
  ], [job]);

  function updateJob(field: keyof SalesJob, value: string | number | boolean) {
    setJob((current) => ({ ...current, [field]: value }));
  }

  async function syncJob(nextJob: SalesJob, nextRows: SalesJob[]) {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setSyncStatus("Catering job saved locally. Add Supabase env to sync.");
      return;
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setSyncStatus("Catering job saved locally. Sign in for Supabase sync.");
      return;
    }

    const { data: remoteJob, error: jobError } = await supabase
      .from("catering_jobs")
      .upsert({
        job_ref: nextJob.jobRef,
        client_name: nextJob.client,
        event_date: nextJob.eventDate,
        event_type: nextJob.eventType,
        total_amount: nextJob.totalAmount,
        deposit_amount: nextJob.depositAmount,
        deposit_paid_at: nextJob.depositPaid ? new Date().toISOString().slice(0, 10) : null,
        balance_amount: nextJob.balanceAmount,
        balance_paid_at: nextJob.balancePaid ? new Date().toISOString().slice(0, 10) : null,
        source_system: "catering_job_console",
        status: nextJob.status,
        notes: nextJob.notes
      }, { onConflict: "job_ref" })
      .select()
      .single();

    if (jobError || !remoteJob) {
      setSyncStatus("Catering job saved locally. Supabase catering_jobs write pending.");
      return;
    }

    await supabase.from("payment_milestones").delete().eq("catering_job_id", remoteJob.id);

    await supabase.from("payment_milestones").insert([
      {
        catering_job_id: remoteJob.id,
        milestone_type: "deposit",
        due_date: nextJob.eventDate,
        amount: nextJob.depositAmount,
        paid_at: nextJob.depositPaid ? new Date().toISOString().slice(0, 10) : null,
        status: nextJob.depositPaid ? "approved" : "pending"
      },
      {
        catering_job_id: remoteJob.id,
        milestone_type: "balance",
        due_date: nextJob.eventDate,
        amount: nextJob.balanceAmount,
        paid_at: nextJob.balancePaid ? new Date().toISOString().slice(0, 10) : null,
        status: nextJob.balancePaid ? "approved" : "pending"
      }
    ]);

    await supabase.from("quotations").upsert({
      catering_job_id: remoteJob.id,
      quotation_ref: `${nextJob.jobRef}-QUOTE`,
      status: nextJob.status === "enquiry" || nextJob.status === "quoted" ? "draft" : "approved",
      subtotal: nextJob.totalAmount,
      discount: 0,
      total: nextJob.totalAmount,
      issued_at: nextJob.status === "enquiry" ? null : new Date().toISOString()
    }, { onConflict: "quotation_ref" });

    await supabase.from("delivery_tasks").delete().eq("catering_job_id", remoteJob.id);

    await supabase.from("delivery_tasks").insert({
      catering_job_id: remoteJob.id,
      provider: "self",
      scheduled_for: nextJob.eventDate ? `${nextJob.eventDate}T09:00:00.000Z` : null,
      status: nextJob.deliveryStatus,
      notes: nextJob.notes
    });

    if (nextJob.invoiceIssued || nextJob.status === "invoiced" || nextJob.balancePaid) {
      await supabase.from("invoices").upsert({
        catering_job_id: remoteJob.id,
        invoice_ref: `${nextJob.jobRef}-INV`,
        amount: nextJob.totalAmount,
        status: nextJob.balancePaid ? "approved" : "pending",
        issued_at: new Date().toISOString(),
        paid_at: nextJob.balancePaid ? new Date().toISOString() : null
      }, { onConflict: "invoice_ref" });
    }

    const record = publishSalesRouteSummaries(nextRows);
    const erpResult = await upsertSupabaseErpRecord(supabase, CATERING_ROUTE, record, SALES_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, CATERING_ROUTE, "catering_job_saved", record, SALES_SOURCE_TABLES);
    }

    setSyncStatus("Catering job saved to Supabase");
  }

  function persist(nextJob: SalesJob, status: string) {
    const stampedJob = { ...nextJob, updatedAt: new Date().toISOString() };
    const { nextRows } = saveJobIntoRows(stampedJob);

    setJob(stampedJob);
    setSyncStatus(status);
    void syncJob(stampedJob, nextRows);
  }

  function saveEdit() {
    const totalAmount = numberValue(String(job.totalAmount));
    const depositAmount = numberValue(String(job.depositAmount));
    const balanceAmount = numberValue(String(job.balanceAmount)) || Math.max(totalAmount - depositAmount, 0);

    persist({
      ...job,
      totalAmount,
      depositAmount,
      balanceAmount,
      invoiceIssued: job.invoiceIssued || job.status === "invoiced" || job.balancePaid,
      status: job.balancePaid ? "completed" : job.status
    }, "Catering job saved locally.");
    setFormOpen(false);
  }

  function markDeposit() {
    persist({
      ...job,
      depositPaid: true,
      status: job.status === "enquiry" || job.status === "quoted" ? "confirmed" : job.status
    }, "Deposit marked paid locally.");
  }

  function markBalance() {
    persist({
      ...job,
      balancePaid: true,
      invoiceIssued: true,
      status: "completed"
    }, "Balance marked paid locally.");
  }

  function issueInvoice() {
    persist({
      ...job,
      invoiceIssued: true,
      status: job.balancePaid ? "completed" : "invoiced"
    }, "Invoice issued locally.");
  }

  function markDelivered() {
    persist({
      ...job,
      deliveryStatus: "delivered",
      status: job.balancePaid ? "completed" : "delivered"
    }, "Delivery marked locally.");
  }

  function cancelJob() {
    persist({
      ...job,
      status: "cancelled"
    }, "Catering job cancelled locally.");
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="catering-job-detail-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <Button asChild className="mb-3 gap-2" size="sm" type="button" variant="outline">
              <Link href="/catering"><RiArrowLeftLine className="size-4" /> Catering CRM</Link>
            </Button>
            <CardTitle>{job.jobRef}</CardTitle>
            <CardDescription>
              Edit the job, update payment milestones, issue the invoice and send delivery status back to the Command Center.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge className={statusClass(job)} variant="secondary">{jobStatusLabel(job)}</Badge>
            <Badge variant="secondary">{syncStatus}</Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 md:grid-cols-4">
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Total</p>
            <p className="text-3xl font-semibold">{money(job.totalAmount)}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Outstanding</p>
            <p className="text-3xl font-semibold text-amber-700">{money(outstanding(job))}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Delivery</p>
            <p className="text-3xl font-semibold capitalize">{job.deliveryStatus}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Invoice</p>
            <p className="text-3xl font-semibold">{job.invoiceIssued ? "Issued" : "Draft"}</p>
          </div>
        </section>

        <FormDialog
          badge="Catering job"
          closeLabel="Close catering job form"
          description="Edit commercial details, payment flags, delivery status and production notes."
          onClose={() => setFormOpen(false)}
          open={formOpen}
          title="Edit catering job"
        >
          <section className="grid gap-3 rounded-2xl border bg-background p-4 md:grid-cols-2 xl:grid-cols-4">
            <Field label="Client">
              <Input aria-label="Client" onChange={(event) => updateJob("client", event.target.value)} value={job.client} />
            </Field>
            <Field label="Event date">
              <Input aria-label="Event date" onChange={(event) => updateJob("eventDate", event.target.value)} value={job.eventDate} />
            </Field>
            <Field label="Event type">
              <Input aria-label="Event type" onChange={(event) => updateJob("eventType", event.target.value)} value={job.eventType} />
            </Field>
            <Field label="Pipeline status">
              <select
                aria-label="Pipeline status"
                className="h-9 w-full rounded-4xl border border-input bg-input/30 px-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onChange={(event) => updateJob("status", event.target.value as PipelineStatus)}
                value={job.status}
              >
                {statusOptions.map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}
              </select>
            </Field>
            <Field label="Total amount">
              <Input aria-label="Total amount" inputMode="decimal" onChange={(event) => updateJob("totalAmount", event.target.value)} value={job.totalAmount} />
            </Field>
            <Field label="Deposit amount">
              <Input aria-label="Deposit amount" inputMode="decimal" onChange={(event) => updateJob("depositAmount", event.target.value)} value={job.depositAmount} />
            </Field>
            <Field label="Balance amount">
              <Input aria-label="Balance amount" inputMode="decimal" onChange={(event) => updateJob("balanceAmount", event.target.value)} value={job.balanceAmount} />
            </Field>
            <Field label="Delivery status">
              <select
                aria-label="Delivery status"
                className="h-9 w-full rounded-4xl border border-input bg-input/30 px-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onChange={(event) => updateJob("deliveryStatus", event.target.value)}
                value={job.deliveryStatus}
              >
                <option>pending</option>
                <option>scheduled</option>
                <option>delivered</option>
              </select>
            </Field>
            <label className="flex min-h-9 items-center gap-2 rounded-4xl border border-input bg-input/30 px-3 text-sm font-medium">
              <input checked={job.depositPaid} onChange={(event) => updateJob("depositPaid", event.target.checked)} type="checkbox" />
              Deposit paid
            </label>
            <label className="flex min-h-9 items-center gap-2 rounded-4xl border border-input bg-input/30 px-3 text-sm font-medium">
              <input checked={job.balancePaid} onChange={(event) => updateJob("balancePaid", event.target.checked)} type="checkbox" />
              Balance paid
            </label>
            <label className="flex min-h-9 items-center gap-2 rounded-4xl border border-input bg-input/30 px-3 text-sm font-medium">
              <input checked={job.invoiceIssued} onChange={(event) => updateJob("invoiceIssued", event.target.checked)} type="checkbox" />
              Invoice issued
            </label>
            <div className="flex flex-wrap gap-2">
              <Button className="gap-2" onClick={saveEdit} type="button">
                <RiSave3Line className="size-4" />
                Save job
              </Button>
              <Button onClick={() => setFormOpen(false)} type="button" variant="outline">Cancel</Button>
            </div>
            <Textarea
              aria-label="Job notes"
              className="min-h-20 xl:col-span-4"
              onChange={(event) => updateJob("notes", event.target.value)}
              placeholder="Production requirements, delivery instructions, customer requests"
              value={job.notes}
            />
          </section>
        </FormDialog>

        <section className="flex flex-wrap gap-2">
          <Button className="gap-2" onClick={() => setFormOpen(true)} type="button">
            <RiEditLine className="size-4" />
            Edit job
          </Button>
          <Button className="gap-2" onClick={markDeposit} type="button" variant="outline"><RiBankCardLine className="size-4" /> Mark deposit</Button>
          <Button className="gap-2" onClick={issueInvoice} type="button" variant="outline"><RiFileList3Line className="size-4" /> Issue invoice</Button>
          <Button className="gap-2" onClick={markDelivered} type="button" variant="outline"><RiTruckLine className="size-4" /> Mark delivered</Button>
          <Button className="gap-2" onClick={markBalance} type="button" variant="outline"><RiBankCardLine className="size-4" /> Mark balance</Button>
          <Button className="gap-2 text-destructive" onClick={cancelJob} type="button" variant="outline"><RiCloseCircleLine className="size-4" /> Cancel job</Button>
        </section>

        <section className="grid gap-4 xl:grid-cols-2">
          <div className="grid gap-3">
            <div>
              <h3 className="font-semibold">Payment milestones</h3>
              <p className="text-sm text-muted-foreground">Deposit and balance stay separate so AR remains visible.</p>
            </div>
            <div className="grid gap-3 md:hidden">
              {paymentRows.map((row) => (
                <div className="rounded-2xl border bg-background p-4" key={row.milestone}>
                  <div className="flex items-center justify-between">
                    <strong>{row.milestone}</strong>
                    <Badge variant="secondary">{row.status}</Badge>
                  </div>
                  <div className="mt-3 flex justify-between text-sm"><span className="text-muted-foreground">Amount</span><span>{money(row.amount)}</span></div>
                  <p className="mt-2 text-sm text-muted-foreground">{row.action}</p>
                </div>
              ))}
            </div>
            <div className="hidden rounded-2xl border bg-background md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Milestone</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paymentRows.map((row) => (
                    <TableRow key={row.milestone}>
                      <TableCell>{row.milestone}</TableCell>
                      <TableCell>{money(row.amount)}</TableCell>
                      <TableCell>{row.status}</TableCell>
                      <TableCell>{row.action}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          <div className="grid gap-3">
            <div>
              <h3 className="font-semibold">Execution checklist</h3>
              <p className="text-sm text-muted-foreground">Commercial, production, delivery and invoice state in one place.</p>
            </div>
            <div className="grid gap-3 md:hidden">
              {checklist.map((row) => (
                <div className="flex items-center justify-between rounded-2xl border bg-background p-4" key={row.step}>
                  <span>{row.step}</span>
                  <Badge variant="secondary">{row.status}</Badge>
                </div>
              ))}
            </div>
            <div className="hidden rounded-2xl border bg-background md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Block</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {checklist.map((row) => (
                    <TableRow key={row.step}>
                      <TableCell>{row.step}</TableCell>
                      <TableCell>{row.status}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
