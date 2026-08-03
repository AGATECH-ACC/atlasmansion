"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine,
  RiCheckboxCircleLine,
  RiDeleteBinLine,
  RiEditLine,
  RiSave3Line
} from "@remixicon/react";

import { MetricCard } from "@/components/onesystem/app-shell";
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
import {
  deleteSupabaseErpRecord,
  type EditableErpRecord,
  getSupabaseSession,
  loadLocalErpRecords,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";
import type { ApprovalStatus } from "@/lib/db/types";

type FinanceRecordType = "supplier_bill" | "payout" | "correction" | "month_close_review";

type FinanceControlRecord = {
  id: string;
  remoteId?: string;
  recordType: FinanceRecordType;
  reference: string;
  payeeName: string;
  amount: number;
  recordDate: string;
  dueDate: string;
  status: ApprovalStatus;
  sourceTable: string;
  ownerRole: string;
  nextAction: string;
  notes: string;
  updatedAt: string;
};

type FinanceDraft = Omit<FinanceControlRecord, "amount" | "updatedAt"> & {
  amount: string;
};

const FINANCE_ROUTE = "/finance";
const FINANCE_STORAGE_KEY = "atlas-maison-finance-control-records";
const FINANCE_SOURCE_TABLES = ["feedme_daily_sales", "expenses", "supplier_bills", "payouts", "monthly_closes", "finance_corrections"];
const approvalStatuses: ApprovalStatus[] = ["draft", "pending", "approved", "rejected", "voided"];

const recordTypeLabels: Record<FinanceRecordType, string> = {
  supplier_bill: "Supplier bill",
  payout: "Payout",
  correction: "Correction",
  month_close_review: "Month close"
};

const seedFinanceRecords: FinanceControlRecord[] = [
  {
    id: "finance-supplier-butter",
    recordType: "supplier_bill",
    reference: "BILL-PREMIUM-0611",
    payeeName: "Premium Dairy",
    amount: 2100,
    recordDate: "2026-06-11",
    dueDate: "2026-06-18",
    status: "pending",
    sourceTable: "supplier_bills",
    ownerRole: "Owner",
    nextAction: "Approve supplier bill",
    notes: "Butter supplier bill pending owner approval.",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "finance-payout-box",
    recordType: "payout",
    reference: "PAYOUT-0615",
    payeeName: "Box Studio",
    amount: 1000,
    recordDate: "2026-06-15",
    dueDate: "2026-06-15",
    status: "draft",
    sourceTable: "payouts",
    ownerRole: "Owner",
    nextAction: "Review payout",
    notes: "Prepared but not released.",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "finance-close-june",
    recordType: "month_close_review",
    reference: "CLOSE-2026-06",
    payeeName: "June 2026 close",
    amount: 14709,
    recordDate: "2026-06-01",
    dueDate: "2026-06-30",
    status: "pending",
    sourceTable: "monthly_closes",
    ownerRole: "Owner",
    nextAction: "Review close exceptions",
    notes: "Revenue, expenses, AR and supplier bill snapshot waiting for close.",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "finance-correction-ar",
    recordType: "correction",
    reference: "CORR-AR-0614",
    payeeName: "Catering AR",
    amount: 260,
    recordDate: "2026-06-14",
    dueDate: "2026-06-14",
    status: "draft",
    sourceTable: "finance_corrections",
    ownerRole: "Owner",
    nextAction: "Confirm correction reason",
    notes: "Draft correction for a small receivable classification issue.",
    updatedAt: "2026-06-14T00:00:00.000Z"
  }
];

const emptyDraft: FinanceDraft = {
  id: "",
  recordType: "supplier_bill",
  reference: "",
  payeeName: "",
  amount: "0",
  recordDate: "2026-06-14",
  dueDate: "2026-06-21",
  status: "draft",
  sourceTable: "supplier_bills",
  ownerRole: "Owner",
  nextAction: "Review finance record",
  notes: ""
};

function makeFinanceId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `finance-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `finance-${Date.now().toString(36)}`;
}

function numberValue(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function money(value: number) {
  return new Intl.NumberFormat("en-MY", {
    currency: "MYR",
    maximumFractionDigits: 0,
    style: "currency"
  }).format(value);
}

function sourceTableForType(recordType: FinanceRecordType) {
  if (recordType === "supplier_bill") return "supplier_bills";
  if (recordType === "payout") return "payouts";
  if (recordType === "correction") return "finance_corrections";
  return "monthly_closes";
}

function statusClass(status: ApprovalStatus) {
  if (status === "approved") return "bg-emerald-50 text-emerald-700";
  if (status === "pending") return "bg-amber-50 text-amber-800";
  if (status === "rejected" || status === "voided") return "bg-red-50 text-red-700";
  return "bg-muted text-muted-foreground";
}

function loadLocalFinanceRecords() {
  if (typeof window === "undefined") return seedFinanceRecords;

  const raw = window.localStorage.getItem(FINANCE_STORAGE_KEY);
  if (!raw) return seedFinanceRecords;

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as FinanceControlRecord[] : seedFinanceRecords;
  } catch {
    return seedFinanceRecords;
  }
}

function saveLocalFinanceRecords(rows: FinanceControlRecord[]) {
  window.localStorage.setItem(FINANCE_STORAGE_KEY, JSON.stringify(rows));
}

function draftToFinanceRecord(draft: FinanceDraft): FinanceControlRecord {
  const recordType = draft.recordType;
  const fallbackReference = recordType === "payout"
    ? `PAYOUT-${Date.now().toString().slice(-5)}`
    : recordType === "correction"
      ? `CORR-${Date.now().toString().slice(-5)}`
      : recordType === "month_close_review"
        ? `CLOSE-${draft.recordDate.slice(0, 7)}`
        : `BILL-${Date.now().toString().slice(-5)}`;

  return {
    ...draft,
    id: draft.id || makeFinanceId(),
    reference: draft.reference.trim() || fallbackReference,
    payeeName: draft.payeeName.trim() || recordTypeLabels[recordType],
    amount: numberValue(draft.amount),
    sourceTable: sourceTableForType(recordType),
    nextAction: draft.nextAction.trim() || "Review finance record",
    notes: draft.notes.trim(),
    updatedAt: new Date().toISOString()
  };
}

function financeRecordToDraft(record: FinanceControlRecord): FinanceDraft {
  return {
    ...record,
    amount: String(record.amount)
  };
}

function financeErpRecords(rows: FinanceControlRecord[]): EditableErpRecord[] {
  return [...rows]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((row) => ({
      id: row.reference,
      title: `${recordTypeLabels[row.recordType]} - ${row.payeeName}`,
      subtitle: `${row.reference} - atlas.${row.sourceTable} - ${row.notes || "No notes"}`,
      status: row.status,
      owner: row.ownerRole,
      nextAction: row.status === "approved" ? "Locked for reporting" : row.nextAction,
      editableBy: row.status === "approved" ? "Owner correction" : "Owner / Manager",
      lockState: row.status === "approved" ? "Approved; use correction" : "Draft editable",
      amount: money(row.amount),
      updatedAt: row.updatedAt,
      source: "admin"
    }));
}

function publishFinanceRows(rows: FinanceControlRecord[]) {
  const records = financeErpRecords(rows);
  const existing = loadLocalErpRecords(FINANCE_ROUTE, []);
  const ids = new Set(records.map((record) => record.id));
  saveLocalErpRecords(FINANCE_ROUTE, [
    ...records,
    ...existing.filter((record) => !ids.has(record.id))
  ]);
  return records[0];
}

function removePublishedFinanceRecord(recordId: string) {
  const existing = loadLocalErpRecords(FINANCE_ROUTE, []);
  saveLocalErpRecords(FINANCE_ROUTE, existing.filter((record) => record.id !== recordId));
}

function remoteRowsToFinanceRecords(payload: {
  supplierBills: Array<Record<string, unknown>>;
  payouts: Array<Record<string, unknown>>;
  monthlyCloses: Array<Record<string, unknown>>;
  corrections: Array<Record<string, unknown>>;
}) {
  const updatedAt = new Date().toISOString();

  return [
    ...payload.supplierBills.map((row) => ({
      id: `supplier-${String(row.id)}`,
      remoteId: String(row.id),
      recordType: "supplier_bill" as const,
      reference: `BILL-${String(row.id).slice(0, 8)}`,
      payeeName: "Supplier bill",
      amount: Number(row.amount ?? 0),
      recordDate: String(row.bill_date ?? "2026-06-14"),
      dueDate: String(row.due_date ?? row.bill_date ?? "2026-06-14"),
      status: String(row.status ?? "draft") as ApprovalStatus,
      sourceTable: "supplier_bills",
      ownerRole: "Owner",
      nextAction: "Review supplier bill",
      notes: String(row.notes ?? ""),
      updatedAt
    })),
    ...payload.payouts.map((row) => ({
      id: `payout-${String(row.id)}`,
      remoteId: String(row.id),
      recordType: "payout" as const,
      reference: String(row.payout_ref ?? `PAYOUT-${String(row.id).slice(0, 8)}`),
      payeeName: String(row.payee_name ?? "Payout"),
      amount: Number(row.amount ?? 0),
      recordDate: String(row.scheduled_for ?? "2026-06-14"),
      dueDate: String(row.scheduled_for ?? "2026-06-14"),
      status: String(row.status ?? "draft") as ApprovalStatus,
      sourceTable: "payouts",
      ownerRole: "Owner",
      nextAction: "Review payout",
      notes: String(row.payee_type ?? ""),
      updatedAt
    })),
    ...payload.monthlyCloses.map((row) => ({
      id: `close-${String(row.id)}`,
      remoteId: String(row.id),
      recordType: "month_close_review" as const,
      reference: `CLOSE-${String(row.month_start ?? "2026-06").slice(0, 7)}`,
      payeeName: "Month close",
      amount: Number(row.net_profit ?? 0),
      recordDate: String(row.month_start ?? "2026-06-01"),
      dueDate: String(row.month_start ?? "2026-06-01"),
      status: String(row.status ?? "draft") as ApprovalStatus,
      sourceTable: "monthly_closes",
      ownerRole: "Owner",
      nextAction: "Review month close",
      notes: `${money(Number(row.outstanding_ar ?? 0))} AR carry forward`,
      updatedAt
    })),
    ...payload.corrections.map((row) => ({
      id: `correction-${String(row.id)}`,
      remoteId: String(row.id),
      recordType: "correction" as const,
      reference: `CORR-${String(row.id).slice(0, 8)}`,
      payeeName: String(row.owner_table ?? "Finance correction"),
      amount: Number(row.amount_delta ?? 0),
      recordDate: String(row.created_at ?? "2026-06-14").slice(0, 10),
      dueDate: String(row.created_at ?? "2026-06-14").slice(0, 10),
      status: String(row.status ?? "pending") as ApprovalStatus,
      sourceTable: "finance_corrections",
      ownerRole: "Owner",
      nextAction: "Review correction",
      notes: String(row.reason ?? ""),
      updatedAt
    }))
  ];
}

function NativeSelect({
  label,
  value,
  onChange,
  children
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <select
      aria-label={label}
      className="h-9 w-full rounded-4xl border border-input bg-input/30 px-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      onChange={(event) => onChange(event.target.value)}
      value={value}
    >
      {children}
    </select>
  );
}

export function FinanceControlConsole() {
  const [rows, setRows] = useState<FinanceControlRecord[]>(seedFinanceRecords);
  const [draft, setDraft] = useState<FinanceDraft>(emptyDraft);
  const [formOpen, setFormOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase finance sync ready" : "Local finance control active");

  useEffect(() => {
    let active = true;
    const localRows = loadLocalFinanceRecords();
    setRows(localRows);
    publishFinanceRows(localRows);

    async function loadRemoteFinance() {
      const supabase = createBrowserSupabaseClient();
      const session = supabase ? await getSupabaseSession(supabase) : null;

      if (!supabase || !session) {
        setSyncStatus("Local finance control active. Sign in for Supabase sync.");
        return;
      }

      const [supplierBills, payouts, monthlyCloses, corrections] = await Promise.all([
        supabase.from("supplier_bills").select("*").order("created_at", { ascending: false }).limit(20),
        supabase.from("payouts").select("*").order("created_at", { ascending: false }).limit(20),
        supabase.from("monthly_closes").select("*").order("created_at", { ascending: false }).limit(12),
        supabase.from("finance_corrections").select("*").order("created_at", { ascending: false }).limit(20)
      ]);

      if (!active) return;

      if (supplierBills.error || payouts.error || monthlyCloses.error || corrections.error) {
        setSyncStatus("Local finance control active. Apply finance table schema/RLS.");
        return;
      }

      const remoteRows = remoteRowsToFinanceRecords({
        supplierBills: supplierBills.data ?? [],
        payouts: payouts.data ?? [],
        monthlyCloses: monthlyCloses.data ?? [],
        corrections: corrections.data ?? []
      });

      if (remoteRows.length) {
        setRows(remoteRows);
        saveLocalFinanceRecords(remoteRows);
        publishFinanceRows(remoteRows);
        setSyncStatus("Finance records loaded from Supabase");
      }
    }

    void loadRemoteFinance();

    return () => {
      active = false;
    };
  }, []);

  const totals = useMemo(() => ({
    pendingValue: rows.filter((row) => row.status === "pending" || row.status === "draft").reduce((sum, row) => sum + Math.abs(row.amount), 0),
    approvedValue: rows.filter((row) => row.status === "approved").reduce((sum, row) => sum + Math.abs(row.amount), 0),
    pendingCount: rows.filter((row) => row.status === "pending" || row.status === "draft").length,
    corrections: rows.filter((row) => row.recordType === "correction").length
  }), [rows]);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;

    return rows.filter((row) =>
      [row.reference, row.payeeName, row.recordType, row.status, row.sourceTable, row.nextAction, row.notes]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [query, rows]);

  function persist(nextRows: FinanceControlRecord[], status: string) {
    setRows(nextRows);
    saveLocalFinanceRecords(nextRows);
    publishFinanceRows(nextRows);
    setSyncStatus(status);
  }

  async function syncFinanceRecord(record: FinanceControlRecord, nextRows: FinanceControlRecord[]) {
    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session) {
      const status = "Finance record not saved. Sign in for Supabase sync.";
      setSyncStatus(status);
      return { ok: false, rows: nextRows, status };
    }

    let remoteId = record.remoteId;
    let remoteOk = false;

    if (record.recordType === "supplier_bill") {
      const payload = {
        bill_date: record.recordDate,
        due_date: record.dueDate || null,
        amount: record.amount,
        status: record.status,
        document_url: null,
        notes: record.notes || record.reference
      };
      const result = remoteId
        ? await supabase.from("supplier_bills").update(payload).eq("id", remoteId).select().single()
        : await supabase.from("supplier_bills").insert(payload).select().single();
      remoteOk = !result.error && Boolean(result.data);
      remoteId = result.data?.id ? String(result.data.id) : remoteId;
    }

    if (record.recordType === "payout") {
      const result = await supabase
        .from("payouts")
        .upsert({
          payout_ref: record.reference,
          payee_type: "supplier",
          payee_name: record.payeeName,
          amount: record.amount,
          scheduled_for: record.dueDate || record.recordDate,
          status: record.status,
          approved_by: record.status === "approved" ? session.user.id : null,
          approved_at: record.status === "approved" ? new Date().toISOString() : null
        }, { onConflict: "payout_ref" })
        .select()
        .single();
      remoteOk = !result.error && Boolean(result.data);
      remoteId = result.data?.id ? String(result.data.id) : remoteId;
    }

    if (record.recordType === "correction") {
      const payload = {
        owner_table: "finance_control",
        owner_id: session.user.id,
        correction_type: record.reference,
        amount_delta: record.amount,
        reason: record.notes || record.nextAction,
        status: record.status,
        requested_by: session.user.id,
        approved_by: record.status === "approved" ? session.user.id : null,
        approved_at: record.status === "approved" ? new Date().toISOString() : null
      };
      const result = remoteId
        ? await supabase.from("finance_corrections").update(payload).eq("id", remoteId).select().single()
        : await supabase.from("finance_corrections").insert(payload).select().single();
      remoteOk = !result.error && Boolean(result.data);
      remoteId = result.data?.id ? String(result.data.id) : remoteId;
    }

    if (record.recordType === "month_close_review") {
      const result = await supabase
        .from("monthly_closes")
        .upsert({
          month_start: record.recordDate.slice(0, 7) + "-01",
          feedme_main: 0,
          feedme_kiosk: 0,
          catering_collected: 0,
          total_expenses: 0,
          outstanding_ar: 0,
          net_profit: record.amount,
          status: record.status,
          closed_by: record.status === "approved" ? session.user.id : null,
          closed_at: record.status === "approved" ? new Date().toISOString() : null
        }, { onConflict: "month_start" })
        .select()
        .single();
      remoteOk = !result.error && Boolean(result.data);
      remoteId = result.data?.id ? String(result.data.id) : remoteId;
    }

    if (!remoteOk || !remoteId) {
      const status = "Finance record not saved. Supabase finance write failed.";
      setSyncStatus(status);
      return { ok: false, rows: nextRows, status };
    }

    const synced = { ...record, remoteId };
    const syncedRows = nextRows.map((row) => (row.id === synced.id ? synced : row));
    const commandRecord = financeErpRecords([synced])[0];
    setRows(syncedRows);
    saveLocalFinanceRecords(syncedRows);
    publishFinanceRows(syncedRows);

    const erpResult = await upsertSupabaseErpRecord(supabase, FINANCE_ROUTE, commandRecord, FINANCE_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, FINANCE_ROUTE, "finance_record_saved", commandRecord, FINANCE_SOURCE_TABLES);
    }

    const status = erpResult.ok ? "Finance record saved to Supabase" : `Finance record saved to Supabase. Route summary pending: ${erpResult.status}`;
    setSyncStatus(status);
    return { ok: true, rows: syncedRows, status };
  }

  async function saveRecord() {
    const record = draftToFinanceRecord(draft);
    const nextRows = rows.some((row) => row.id === record.id)
      ? rows.map((row) => (row.id === record.id ? record : row))
      : [record, ...rows];

    setSyncStatus("Saving finance record to Supabase...");
    const result = await syncFinanceRecord(record, nextRows);

    if (!result.ok) {
      return;
    }

    setDraft(emptyDraft);
    setFormOpen(false);
  }

  function editRecord(record: FinanceControlRecord) {
    setDraft(financeRecordToDraft(record));
    setFormOpen(true);
  }

  function openCreateRecord() {
    setDraft(emptyDraft);
    setFormOpen(true);
  }

  function closeRecordForm() {
    setFormOpen(false);
    setDraft(emptyDraft);
  }

  async function updateRecord(record: FinanceControlRecord, patch: Partial<FinanceControlRecord>) {
    const nextRecord = { ...record, ...patch, updatedAt: new Date().toISOString() };
    const nextRows = rows.map((row) => (row.id === record.id ? nextRecord : row));
    setSyncStatus("Saving finance record to Supabase...");
    await syncFinanceRecord(nextRecord, nextRows);
  }

  async function syncDeleteFinanceRecord(record: FinanceControlRecord) {
    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session) {
      const status = "Finance record not deleted. Sign in for Supabase delete.";
      setSyncStatus(status);
      return { ok: false, status };
    }

    let tableDeleteError: string | null = null;

    if (record.remoteId && record.recordType === "supplier_bill") {
      const { error } = await supabase.from("supplier_bills").delete().eq("id", record.remoteId);
      tableDeleteError = error?.message ?? null;
    }

    if (record.remoteId && record.recordType === "payout") {
      const { error } = await supabase.from("payouts").delete().eq("id", record.remoteId);
      tableDeleteError = error?.message ?? null;
    }

    if (record.remoteId && record.recordType === "correction") {
      const { error } = await supabase.from("finance_corrections").delete().eq("id", record.remoteId);
      tableDeleteError = error?.message ?? null;
    }

    if (record.remoteId && record.recordType === "month_close_review") {
      const { error } = await supabase.from("monthly_closes").delete().eq("id", record.remoteId);
      tableDeleteError = error?.message ?? null;
    }

    if (tableDeleteError) {
      const status = `Finance record not deleted. Supabase finance delete failed: ${tableDeleteError}`;
      setSyncStatus(status);
      return { ok: false, status };
    }

    const erpResult = await deleteSupabaseErpRecord(supabase, record.reference);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, FINANCE_ROUTE, "finance_record_deleted", financeErpRecords([record])[0], FINANCE_SOURCE_TABLES);
    }

    const status = erpResult.ok ? "Finance record deleted from Supabase" : `Finance record deleted from Supabase. Route summary pending: ${erpResult.status}`;
    setSyncStatus(status);
    return { ok: true, status };
  }

  async function deleteRecord(record: FinanceControlRecord) {
    if (!(await confirmDestructiveAction({ itemName: `finance record ${record.reference}` }))) return;

    const nextRows = rows.filter((row) => row.id !== record.id);
    setSyncStatus("Deleting finance record from Supabase...");
    const result = await syncDeleteFinanceRecord(record);

    if (!result.ok) {
      return;
    }

    persist(nextRows, result.status);
    removePublishedFinanceRecord(record.reference);
  }

  function updateDraft(field: keyof FinanceDraft, value: string) {
    setDraft((current) => {
      if (field === "recordType") {
        return {
          ...current,
          recordType: value as FinanceRecordType,
          sourceTable: sourceTableForType(value as FinanceRecordType)
        };
      }

      return { ...current, [field]: value };
    });
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="finance-control-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>Finance Control Desk</CardTitle>
            <CardDescription>
              Review supplier bills, payouts, corrections and close records from one finance work queue.
            </CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <MetricCard detail="Draft or pending money records" label="Pending Value" tone="warn" value={money(totals.pendingValue)} />
          <MetricCard detail="Approved finance records" label="Approved Value" tone="good" value={money(totals.approvedValue)} />
          <MetricCard detail="Owner queue" label="Needs Review" value={`${totals.pendingCount}`} />
          <MetricCard detail="Correction records" label="Corrections" value={`${totals.corrections}`} />
        </section>

        <FormDialog
          badge={draft.id ? "Edit finance record" : "Create finance record"}
          closeLabel="Close finance form"
          description="Review supplier bills, payouts, corrections and close records from one finance workflow."
          onClose={closeRecordForm}
          open={formOpen}
          title={draft.id ? "Edit Finance Record" : "Create Finance Record"}
        >
          <section className="grid gap-3 rounded-2xl border bg-background p-4 md:grid-cols-2 xl:grid-cols-6">
            <NativeSelect label="Finance record type" onChange={(value) => updateDraft("recordType", value)} value={draft.recordType}>
              {Object.entries(recordTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </NativeSelect>
            <Input aria-label="Finance reference" onChange={(event) => updateDraft("reference", event.target.value)} placeholder="Reference" value={draft.reference} />
            <Input aria-label="Payee or record name" className="xl:col-span-2" onChange={(event) => updateDraft("payeeName", event.target.value)} placeholder="Payee or record name" value={draft.payeeName} />
            <Input aria-label="Finance amount" inputMode="decimal" onChange={(event) => updateDraft("amount", event.target.value)} placeholder="Amount" value={draft.amount} />
            <NativeSelect label="Finance status" onChange={(value) => updateDraft("status", value)} value={draft.status}>
              {approvalStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
            </NativeSelect>
            <Input aria-label="Finance record date" onChange={(event) => updateDraft("recordDate", event.target.value)} placeholder="Record date" value={draft.recordDate} />
            <Input aria-label="Finance due date" onChange={(event) => updateDraft("dueDate", event.target.value)} placeholder="Due date" value={draft.dueDate} />
            <Input aria-label="Finance source table" onChange={(event) => updateDraft("sourceTable", event.target.value)} placeholder="Source table" value={draft.sourceTable} />
            <NativeSelect label="Finance owner role" onChange={(value) => updateDraft("ownerRole", value)} value={draft.ownerRole}>
              <option>Owner</option>
              <option>Manager</option>
              <option>Accountant / Viewer</option>
            </NativeSelect>
            <Input aria-label="Finance next action" className="xl:col-span-2" onChange={(event) => updateDraft("nextAction", event.target.value)} placeholder="Next action" value={draft.nextAction} />
            <Textarea
              aria-label="Finance notes"
              className="min-h-14 xl:col-span-6"
              onChange={(event) => updateDraft("notes", event.target.value)}
              placeholder="Approval reason, supplier context, correction note, payout instruction"
              value={draft.notes}
            />
            <div className="flex flex-wrap gap-2 xl:col-span-6">
              <Button className="gap-2" onClick={() => void saveRecord()} type="button">
                {draft.id ? <RiSave3Line className="size-4" /> : <RiAddLine className="size-4" />}
                {draft.id ? "Save finance record" : "Create finance record"}
              </Button>
              <Button onClick={closeRecordForm} type="button" variant="outline">Cancel</Button>
            </div>
          </section>
        </FormDialog>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold">Finance queue list</h3>
            <p className="text-sm text-muted-foreground">Each finance row can be edited, approved, moved back to draft or deleted here.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button className="gap-2" onClick={openCreateRecord} type="button">
              <RiAddLine className="size-4" />
              Create finance record
            </Button>
            <Input
              aria-label="Search finance"
              className="h-9 sm:w-72"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search finance"
              value={query}
            />
          </div>
        </div>

        <div className="grid gap-3 md:hidden">
          {filteredRows.map((record) => (
            <div className="rounded-2xl border bg-background p-4" key={`mobile-${record.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{record.payeeName}</div>
                  <p className="text-xs text-muted-foreground">{record.reference} - {recordTypeLabels[record.recordType]}</p>
                </div>
                <Badge className={statusClass(record.status)} variant="secondary">{record.status}</Badge>
              </div>
              <div className="mt-3 grid gap-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Amount</span><span>{money(record.amount)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Due</span><span>{record.dueDate}</span></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => editRecord(record)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                <Button onClick={() => void updateRecord(record, { status: "approved", nextAction: "Locked for reporting" })} size="sm" type="button" variant="outline"><RiCheckboxCircleLine className="size-4" /> Approve</Button>
                <Button onClick={() => void updateRecord(record, { status: "draft", nextAction: "Review finance record" })} size="sm" type="button" variant="outline">Move draft</Button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden rounded-2xl border bg-background md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Record</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Due</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((record) => (
                <TableRow key={record.id}>
                  <TableCell className="whitespace-normal">
                    <div className="font-medium">{record.payeeName}</div>
                    <p className="text-xs text-muted-foreground">{record.reference} - {record.notes || record.nextAction}</p>
                  </TableCell>
                  <TableCell>{recordTypeLabels[record.recordType]}</TableCell>
                  <TableCell className="font-mono text-xs">atlas.{record.sourceTable}</TableCell>
                  <TableCell>{record.dueDate}</TableCell>
                  <TableCell className="text-right">{money(record.amount)}</TableCell>
                  <TableCell><Badge className={statusClass(record.status)} variant="secondary">{record.status}</Badge></TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button onClick={() => editRecord(record)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                      <Button onClick={() => void updateRecord(record, { status: "approved", nextAction: "Locked for reporting" })} size="sm" type="button" variant="outline">Approve</Button>
                      <Button onClick={() => void updateRecord(record, { status: "draft", nextAction: "Review finance record" })} size="sm" type="button" variant="outline">Move draft</Button>
                      <Button className="text-destructive" onClick={() => void deleteRecord(record)} size="sm" type="button" variant="outline"><RiDeleteBinLine className="size-4" /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
