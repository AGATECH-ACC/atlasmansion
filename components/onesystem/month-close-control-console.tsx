"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine,
  RiCheckboxCircleLine,
  RiDeleteBinLine,
  RiEditLine,
  RiFileWarningLine,
  RiLockLine,
  RiSave3Line
} from "@remixicon/react";

import { MetricCard } from "@/components/onesystem/app-shell";
import { FormDialog } from "@/components/onesystem/form-dialog";
import { loadLocalSales, outstanding as cateringOutstanding } from "@/components/onesystem/sales-pipeline-console";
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
  getSupabaseSession,
  loadLocalErpRecords,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  type EditableErpRecord,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import { loadPhase1Records } from "@/lib/phase1/browser-store";
import { calculateCompanyProfitAndLoss, calculateProfitAndLoss, seedPhase1Records } from "@/lib/phase1/finance-ledger";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv, type BrowserSupabaseClient } from "@/lib/supabase/browser";
import type { FinanceCorrection, MonthlyClose } from "@/lib/db/types";

type CloseStatus = "draft" | "pending" | "approved";

type MonthCloseSnapshot = {
  id: string;
  remoteId?: string;
  monthStart: string;
  feedmeMain: number;
  feedmeKiosk: number;
  cateringCollected: number;
  totalExpenses: number;
  outstandingAR: number;
  wastageLoss: number;
  netProfit: number;
  status: CloseStatus;
  exceptions: string[];
  correctionReason: string;
  closedAt?: string;
  updatedAt: string;
};

const MONTH_CLOSE_ROUTE = "/finance/month-close";
const FINANCE_ROUTE = "/finance";
const MONTH_CLOSE_STORAGE_KEY = "atlas-maison-month-close-snapshots";
const MONTH_CLOSE_SOURCE_TABLES = ["monthly_closes", "company_pnl_monthly", "company_finance_lines", "company_allocations", "feedme_daily_sales", "expenses", "catering_jobs", "supplier_bills", "finance_corrections"];

function money(value: number) {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    maximumFractionDigits: 0
  }).format(value);
}

function numberValue(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function currentMonthStart() {
  return "2026-06-01";
}

function makeSnapshotId(monthStart: string) {
  return `month-close-${monthStart}`;
}

function statusClass(status: CloseStatus) {
  if (status === "approved") return "bg-emerald-50 text-emerald-700";
  if (status === "pending") return "bg-amber-50 text-amber-800";
  return "bg-blue-50 text-blue-700";
}

function loadLocalSnapshots() {
  if (typeof window === "undefined") return [] as MonthCloseSnapshot[];

  const raw = window.localStorage.getItem(MONTH_CLOSE_STORAGE_KEY);
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as MonthCloseSnapshot[] : [];
  } catch {
    return [];
  }
}

function saveLocalSnapshots(rows: MonthCloseSnapshot[]) {
  window.localStorage.setItem(MONTH_CLOSE_STORAGE_KEY, JSON.stringify(rows));
}

function normalizeCloseStatus(status: string): CloseStatus {
  return status === "approved" || status === "pending" ? status : "draft";
}

function snapshotFromRemote(row: MonthlyClose, correction?: FinanceCorrection): MonthCloseSnapshot {
  return {
    id: makeSnapshotId(row.month_start),
    remoteId: row.id,
    monthStart: row.month_start,
    feedmeMain: Number(row.feedme_main ?? 0),
    feedmeKiosk: Number(row.feedme_kiosk ?? 0),
    cateringCollected: Number(row.catering_collected ?? 0),
    totalExpenses: Number(row.total_expenses ?? 0),
    outstandingAR: Number(row.outstanding_ar ?? 0),
    wastageLoss: 0,
    netProfit: Number(row.net_profit ?? 0),
    status: normalizeCloseStatus(row.status),
    exceptions: correction ? ["Correction requested"] : [],
    correctionReason: correction?.reason ?? "",
    closedAt: row.closed_at ?? undefined,
    updatedAt: row.closed_at ?? row.created_at
  };
}

function buildCurrentSnapshot(monthStart = currentMonthStart(), useBrowserLedgers = false): MonthCloseSnapshot {
  const phase1 = useBrowserLedgers ? loadPhase1Records() : seedPhase1Records();
  const pnl = calculateProfitAndLoss(phase1);
  const companyPnl = calculateCompanyProfitAndLoss(phase1);
  const salesRows = useBrowserLedgers ? loadLocalSales() : [];
  const currentSalesRows = salesRows.length ? salesRows : [];
  const cateringCollected = currentSalesRows.reduce((sum, job) => (
    sum + (job.depositPaid ? job.depositAmount : 0) + (job.balancePaid ? job.balanceAmount : 0)
  ), pnl.cateringCollected);
  const outstandingAR = currentSalesRows.reduce((sum, job) => sum + cateringOutstanding(job), pnl.outstandingAR);
  const feedmeMain = companyPnl.bakery.totalRevenue;
  const feedmeKiosk = companyPnl.cafe.totalRevenue;
  const pendingExpenses = phase1.expenses.filter((expense) => !expense.approved).length;
  const missingReceipts = phase1.expenses.filter((expense) => expense.receiptStatus === "Missing").length;
  const exceptions = [
    pendingExpenses ? `${pendingExpenses} expense drafts not approved` : "",
    missingReceipts ? `${missingReceipts} expenses missing receipts` : "",
    outstandingAR ? `${money(outstandingAR)} catering AR carries forward` : ""
  ].filter(Boolean);
  const totalRevenue = feedmeMain + feedmeKiosk;

  return {
    id: makeSnapshotId(monthStart),
    monthStart,
    feedmeMain,
    feedmeKiosk,
    cateringCollected,
    totalExpenses: companyPnl.combined.expensesTotal + pnl.wastageLoss,
    outstandingAR: companyPnl.combined.outstandingAR || outstandingAR,
    wastageLoss: pnl.wastageLoss,
    netProfit: totalRevenue - companyPnl.combined.expensesTotal - pnl.wastageLoss,
    status: exceptions.length ? "pending" : "draft",
    exceptions,
    correctionReason: "",
    updatedAt: new Date().toISOString()
  };
}

function snapshotRecord(snapshot: MonthCloseSnapshot): EditableErpRecord {
  return {
    id: "CLOSE-SNAPSHOT",
    title: `${snapshot.monthStart.slice(0, 7)} close`,
    subtitle: `${money(snapshot.netProfit)} net profit, ${money(snapshot.outstandingAR)} AR carry forward`,
    status: snapshot.status === "approved" ? "Approved" : snapshot.exceptions.length ? "Review" : "Draft",
    owner: snapshot.status === "approved" ? "Owner" : "Manager",
    nextAction: snapshot.status === "approved" ? "Export reports" : snapshot.exceptions.length ? "Review exceptions" : "Owner close",
    editableBy: snapshot.status === "approved" ? "Owner correction" : "Manager",
    lockState: snapshot.status === "approved" ? "Locked after close" : "Draft editable",
    amount: money(snapshot.netProfit),
    updatedAt: snapshot.updatedAt,
    source: "admin"
  };
}

function publishMonthClose(snapshot: MonthCloseSnapshot) {
  const record = snapshotRecord(snapshot);
  const routeRows = loadLocalErpRecords(MONTH_CLOSE_ROUTE, []);
  saveLocalErpRecords(MONTH_CLOSE_ROUTE, [record, ...routeRows.filter((row) => row.id !== record.id)]);

  const financeRows = loadLocalErpRecords(FINANCE_ROUTE, []);
  saveLocalErpRecords(FINANCE_ROUTE, [record, ...financeRows.filter((row) => row.id !== record.id)]);

  return record;
}

function unpublishMonthClose() {
  const routeRows = loadLocalErpRecords(MONTH_CLOSE_ROUTE, []);
  saveLocalErpRecords(MONTH_CLOSE_ROUTE, routeRows.filter((row) => row.id !== "CLOSE-SNAPSHOT"));

  const financeRows = loadLocalErpRecords(FINANCE_ROUTE, []);
  saveLocalErpRecords(FINANCE_ROUTE, financeRows.filter((row) => row.id !== "CLOSE-SNAPSHOT"));
}

export function MonthCloseControlConsole() {
  const [snapshots, setSnapshots] = useState<MonthCloseSnapshot[]>([]);
  const [draft, setDraft] = useState<MonthCloseSnapshot>(() => buildCurrentSnapshot(currentMonthStart(), false));
  const [formOpen, setFormOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase month close sync ready" : "Local month close active");

  useEffect(() => {
    const localSnapshots = loadLocalSnapshots();
    const initialSnapshot = localSnapshots[0] ?? buildCurrentSnapshot(currentMonthStart(), true);
    const nextSnapshots = localSnapshots.length ? localSnapshots : [initialSnapshot];

    setSnapshots(nextSnapshots);
    setDraft(initialSnapshot);
    publishMonthClose(initialSnapshot);
    void loadRemoteSnapshots();
  }, []);

  const totals = useMemo(() => ({
    revenue: draft.feedmeMain + draft.feedmeKiosk + draft.cateringCollected,
    approvedClosed: snapshots.filter((snapshot) => snapshot.status === "approved").length,
    pendingReview: snapshots.filter((snapshot) => snapshot.status !== "approved").length
  }), [draft, snapshots]);

  function persist(nextSnapshot: MonthCloseSnapshot, status: string) {
    const stampedSnapshot = { ...nextSnapshot, updatedAt: new Date().toISOString() };
    const nextSnapshots = snapshots.some((snapshot) => snapshot.id === stampedSnapshot.id)
      ? snapshots.map((snapshot) => (snapshot.id === stampedSnapshot.id ? stampedSnapshot : snapshot))
      : [stampedSnapshot, ...snapshots];

    setDraft(stampedSnapshot);
    setSnapshots(nextSnapshots);
    saveLocalSnapshots(nextSnapshots);
    publishMonthClose(stampedSnapshot);
    setSyncStatus(status);
    void syncSnapshot(stampedSnapshot);
  }

  async function loadRemoteSnapshots() {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) return;

    const session = await getSupabaseSession(supabase);
    if (!session) return;

    const [{ data: closeRows, error: closeError }, { data: correctionRows }, { data: companyPnlRows, error: companyPnlError }] = await Promise.all([
      supabase.from("monthly_closes").select("*").order("month_start", { ascending: false }),
      supabase
        .from("finance_corrections")
        .select("*")
        .eq("owner_table", "monthly_closes")
        .eq("correction_type", "month_close_note")
        .order("created_at", { ascending: false }),
      supabase
        .from("company_pnl_monthly")
        .select("*")
        .order("month_start", { ascending: false })
    ]);

    if (companyPnlError && (closeError || !closeRows?.length)) return;

    const correctionsByCloseId = new Map<string, FinanceCorrection>();

    for (const correction of correctionRows ?? []) {
      if (!correctionsByCloseId.has(correction.owner_id)) {
        correctionsByCloseId.set(correction.owner_id, correction);
      }
    }

    const companyRows = companyPnlRows ?? [];
    const monthKeys = Array.from(new Set(companyRows.map((row) => String(row.month_start))));
    const remoteSnapshots = monthKeys.length
      ? monthKeys.map((monthStart) => {
        const combined = companyRows.find((row) => row.month_start === monthStart && row.company_key === "combined");
        const bakery = companyRows.find((row) => row.month_start === monthStart && row.company_key === "bakery");
        const cafe = companyRows.find((row) => row.month_start === monthStart && row.company_key === "cafe");

        return {
          id: makeSnapshotId(monthStart),
          monthStart,
          feedmeMain: Number(bakery?.total_revenue ?? 0),
          feedmeKiosk: Number(cafe?.total_revenue ?? 0),
          cateringCollected: Number(combined?.catering_collected ?? 0),
          totalExpenses: Number(combined?.total_expenses ?? 0),
          outstandingAR: Number(combined?.outstanding_ar ?? 0),
          wastageLoss: 0,
          netProfit: Number(combined?.net_profit ?? 0),
          status: "draft" as CloseStatus,
          exceptions: Number(combined?.outstanding_ar ?? 0) ? [`${money(Number(combined?.outstanding_ar ?? 0))} catering AR carries forward`] : [],
          correctionReason: "",
          updatedAt: new Date().toISOString()
        };
      })
      : (closeRows ?? []).map((row) => snapshotFromRemote(row, correctionsByCloseId.get(row.id)));

    setSnapshots(remoteSnapshots);
    setDraft(remoteSnapshots[0]);
    saveLocalSnapshots(remoteSnapshots);
    const record = publishMonthClose(remoteSnapshots[0]);
    await Promise.all([
      upsertSupabaseErpRecord(supabase, MONTH_CLOSE_ROUTE, record, MONTH_CLOSE_SOURCE_TABLES),
      upsertSupabaseErpRecord(supabase, FINANCE_ROUTE, record, MONTH_CLOSE_SOURCE_TABLES)
    ]);
    setSyncStatus("Loaded live month closes from Supabase");
  }

  async function syncSnapshot(snapshot: MonthCloseSnapshot) {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setSyncStatus("Month close saved locally. Add Supabase env to sync.");
      return;
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setSyncStatus("Month close saved locally. Sign in for Supabase sync.");
      return;
    }

    const closePayload: Partial<MonthlyClose> = {
      month_start: snapshot.monthStart,
      feedme_main: snapshot.feedmeMain,
      feedme_kiosk: snapshot.feedmeKiosk,
      catering_collected: snapshot.cateringCollected,
      total_expenses: snapshot.totalExpenses,
      outstanding_ar: snapshot.outstandingAR,
      net_profit: snapshot.netProfit,
      status: snapshot.status,
      closed_by: snapshot.status === "approved" ? session.user.id : null,
      closed_at: snapshot.status === "approved" ? snapshot.closedAt ?? new Date().toISOString() : null
    };

    const { data, error } = await supabase
      .from("monthly_closes")
      .upsert(closePayload, { onConflict: "month_start" })
      .select()
      .single();

    if (error || !data) {
      setSyncStatus("Month close saved locally. Supabase monthly_closes write pending.");
      return;
    }

    await supabase
      .from("finance_corrections")
      .delete()
      .eq("owner_table", "monthly_closes")
      .eq("owner_id", data.id)
      .eq("correction_type", "month_close_note");

    if (snapshot.correctionReason.trim()) {
      await supabase.from("finance_corrections").insert({
        owner_table: "monthly_closes",
        owner_id: data.id,
        correction_type: "month_close_note",
        amount_delta: 0,
        reason: snapshot.correctionReason,
        status: "pending",
        requested_by: session.user.id
      });
    }

    const syncedSnapshot = { ...snapshot, remoteId: data.id };
    const record = publishMonthClose(syncedSnapshot);
    setSnapshots((current) => {
      const nextSnapshots = current.some((row) => row.id === syncedSnapshot.id)
        ? current.map((row) => (row.id === syncedSnapshot.id ? syncedSnapshot : row))
        : [syncedSnapshot, ...current];

      saveLocalSnapshots(nextSnapshots);
      return nextSnapshots;
    });

    await syncMonthCloseRouteRecords(supabase, record, "month_close_saved");

    setSyncStatus("Month close saved to Supabase");
  }

  async function syncMonthCloseRouteRecords(supabase: BrowserSupabaseClient, record: EditableErpRecord, action: string) {
    const [monthResult, financeResult] = await Promise.all([
      upsertSupabaseErpRecord(supabase, MONTH_CLOSE_ROUTE, record, MONTH_CLOSE_SOURCE_TABLES),
      upsertSupabaseErpRecord(supabase, FINANCE_ROUTE, record, MONTH_CLOSE_SOURCE_TABLES)
    ]);

    if (monthResult.ok || financeResult.ok) {
      await logSupabaseErpRecordAction(supabase, MONTH_CLOSE_ROUTE, action, record, MONTH_CLOSE_SOURCE_TABLES);
    }
  }

  async function deleteRemoteSnapshot(snapshot: MonthCloseSnapshot, fallbackSnapshot?: MonthCloseSnapshot) {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setSyncStatus("Month close deleted locally. Add Supabase env to sync.");
      return;
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setSyncStatus("Month close deleted locally. Sign in for Supabase sync.");
      return;
    }

    if (snapshot.remoteId) {
      await supabase
        .from("finance_corrections")
        .delete()
        .eq("owner_table", "monthly_closes")
        .eq("owner_id", snapshot.remoteId);

      await supabase.from("monthly_closes").delete().eq("id", snapshot.remoteId);
    }

    if (fallbackSnapshot) {
      const fallbackRecord = publishMonthClose(fallbackSnapshot);
      await syncMonthCloseRouteRecords(supabase, fallbackRecord, "month_close_deleted");
    } else {
      await deleteSupabaseErpRecord(supabase, "CLOSE-SNAPSHOT");
      await logSupabaseErpRecordAction(supabase, MONTH_CLOSE_ROUTE, "month_close_deleted", snapshotRecord(snapshot), MONTH_CLOSE_SOURCE_TABLES);
    }

    setSyncStatus("Month close deleted from Supabase");
  }

  function refreshSnapshot() {
    persist(buildCurrentSnapshot(draft.monthStart, true), "Snapshot refreshed from current ledgers.");
  }

  function saveDraft() {
    persist(draft, "Month close draft saved locally.");
    setFormOpen(false);
  }

  function closeMonth() {
    persist({
      ...draft,
      status: "approved",
      closedAt: new Date().toISOString()
    }, "Month approved and locked locally.");
    setFormOpen(false);
  }

  function requestCorrection() {
    persist({
      ...draft,
      status: draft.status === "approved" ? "approved" : "pending",
      exceptions: Array.from(new Set([...draft.exceptions, "Correction requested"]))
    }, "Correction request saved locally.");
    setFormOpen(false);
  }

  function editSnapshot(snapshot: MonthCloseSnapshot) {
    setDraft(snapshot);
    setFormOpen(true);
  }

  async function deleteSnapshot(snapshot: MonthCloseSnapshot) {
    if (!(await confirmDestructiveAction({ itemName: `month close ${snapshot.monthStart}` }))) return;

    const nextSnapshots = snapshots.filter((row) => row.id !== snapshot.id);
    const fallbackSnapshot = nextSnapshots[0];

    setSnapshots(nextSnapshots);
    saveLocalSnapshots(nextSnapshots);

    if (fallbackSnapshot) {
      setDraft(fallbackSnapshot);
      publishMonthClose(fallbackSnapshot);
    } else {
      setDraft(buildCurrentSnapshot(currentMonthStart(), false));
      unpublishMonthClose();
    }

    setSyncStatus("Month close deleted locally.");
    void deleteRemoteSnapshot(snapshot, fallbackSnapshot);
  }

  function openCurrentSnapshot() {
    setDraft(buildCurrentSnapshot(currentMonthStart(), false));
    setFormOpen(true);
  }

  function closeSnapshotForm() {
    setFormOpen(false);
  }

  function updateNumber(field: keyof Pick<MonthCloseSnapshot, "feedmeMain" | "feedmeKiosk" | "cateringCollected" | "totalExpenses" | "outstandingAR" | "wastageLoss" | "netProfit">, value: string) {
    setDraft((current) => ({ ...current, [field]: numberValue(value) }));
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="month-close-control-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>Month Close Control</CardTitle>
            <CardDescription>
              Prepare, review, approve and correct the monthly finance snapshot. Approved closes lock and later fixes use correction entries.
            </CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 md:grid-cols-4">
          <MetricCard detail="Atlas + Atlantis company revenue" label="Revenue" value={money(totals.revenue)} />
          <MetricCard detail="Approved expenses + wastage" label="Costs" tone="warn" value={money(draft.totalExpenses)} />
          <MetricCard detail="Unpaid catering milestones" label="AR Carry Forward" tone="warn" value={money(draft.outstandingAR)} />
          <MetricCard detail={`${totals.approvedClosed} closed / ${totals.pendingReview} open`} label="Net Profit" tone="good" value={money(draft.netProfit)} />
        </section>

        <FormDialog
          badge={draft.status === "approved" ? "Approved close" : "Month close draft"}
          closeLabel="Close month close form"
          description="Prepare, review, approve and correct the monthly finance snapshot."
          onClose={closeSnapshotForm}
          open={formOpen}
          title={`${draft.monthStart.slice(0, 7)} Close`}
        >
          <section className="grid gap-3 rounded-2xl border bg-background p-4 md:grid-cols-2 xl:grid-cols-4">
            <label className="grid gap-1 text-sm font-medium">
              Month start
              <Input aria-label="Month start" onChange={(event) => setDraft({ ...draft, monthStart: event.target.value, id: makeSnapshotId(event.target.value) })} value={draft.monthStart} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Atlas revenue
              <Input aria-label="Atlas revenue" inputMode="decimal" onChange={(event) => updateNumber("feedmeMain", event.target.value)} value={draft.feedmeMain} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Atlantis revenue
              <Input aria-label="Atlantis revenue" inputMode="decimal" onChange={(event) => updateNumber("feedmeKiosk", event.target.value)} value={draft.feedmeKiosk} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Catering collected
              <Input aria-label="Catering collected" inputMode="decimal" onChange={(event) => updateNumber("cateringCollected", event.target.value)} value={draft.cateringCollected} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Total costs
              <Input aria-label="Total costs" inputMode="decimal" onChange={(event) => updateNumber("totalExpenses", event.target.value)} value={draft.totalExpenses} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Outstanding AR
              <Input aria-label="Outstanding AR" inputMode="decimal" onChange={(event) => updateNumber("outstandingAR", event.target.value)} value={draft.outstandingAR} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Net profit
              <Input aria-label="Net profit" inputMode="decimal" onChange={(event) => updateNumber("netProfit", event.target.value)} value={draft.netProfit} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Close status
              <select
                aria-label="Close status"
                className="h-9 w-full rounded-4xl border border-input bg-input/30 px-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onChange={(event) => setDraft({ ...draft, status: event.target.value as CloseStatus })}
                value={draft.status}
              >
                <option value="draft">draft</option>
                <option value="pending">pending review</option>
                <option value="approved">approved</option>
              </select>
            </label>
            <Textarea
              aria-label="Correction reason"
              className="min-h-20 xl:col-span-4"
              onChange={(event) => setDraft({ ...draft, correctionReason: event.target.value })}
              placeholder="Correction reason or owner close note"
              value={draft.correctionReason}
            />
            <div className="flex flex-wrap gap-2 xl:col-span-4">
              <Button className="gap-2" onClick={refreshSnapshot} type="button" variant="outline"><RiAddLine className="size-4" /> Refresh from ledgers</Button>
              <Button className="gap-2" onClick={saveDraft} type="button"><RiSave3Line className="size-4" /> Save draft</Button>
              <Button className="gap-2" onClick={closeMonth} type="button" variant="outline"><RiLockLine className="size-4" /> Close month</Button>
              <Button className="gap-2" onClick={requestCorrection} type="button" variant="outline"><RiFileWarningLine className="size-4" /> Request correction</Button>
              <Button onClick={closeSnapshotForm} type="button" variant="outline">Cancel</Button>
            </div>
          </section>
        </FormDialog>

        <section className="grid gap-4 xl:grid-cols-[1fr_360px]">
          <div className="grid gap-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-semibold">Close snapshots</h3>
                <p className="text-sm text-muted-foreground">Each monthly close can be drafted, reviewed, approved and synced to Supabase.</p>
              </div>
              <Button className="gap-2" onClick={openCurrentSnapshot} type="button">
                <RiAddLine className="size-4" />
                Prepare close
              </Button>
            </div>
            <div className="grid gap-3 md:hidden">
              {snapshots.map((snapshot) => (
                <div className="rounded-2xl border bg-background p-4" key={`mobile-${snapshot.id}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium">{snapshot.monthStart.slice(0, 7)} close</div>
                      <p className="text-xs text-muted-foreground">{money(snapshot.netProfit)} net profit</p>
                    </div>
                    <Badge className={statusClass(snapshot.status)} variant="secondary">{snapshot.status}</Badge>
                  </div>
                  <div className="mt-3 grid gap-2 text-sm">
                    <div className="flex justify-between"><span className="text-muted-foreground">Revenue</span><span>{money(snapshot.feedmeMain + snapshot.feedmeKiosk + snapshot.cateringCollected)}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Costs</span><span>{money(snapshot.totalExpenses)}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">AR</span><span>{money(snapshot.outstandingAR)}</span></div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button className="gap-2" onClick={() => editSnapshot(snapshot)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                    <Button className="gap-2" onClick={() => void deleteSnapshot(snapshot)} size="sm" type="button" variant="destructive"><RiDeleteBinLine className="size-4" /> Delete close</Button>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden rounded-2xl border bg-background md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Month</TableHead>
                    <TableHead>Revenue</TableHead>
                    <TableHead>Costs</TableHead>
                    <TableHead>AR</TableHead>
                    <TableHead>Net Profit</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {snapshots.map((snapshot) => (
                    <TableRow key={snapshot.id}>
                      <TableCell>{snapshot.monthStart.slice(0, 7)}</TableCell>
                      <TableCell>{money(snapshot.feedmeMain + snapshot.feedmeKiosk + snapshot.cateringCollected)}</TableCell>
                      <TableCell>{money(snapshot.totalExpenses)}</TableCell>
                      <TableCell>{money(snapshot.outstandingAR)}</TableCell>
                      <TableCell>{money(snapshot.netProfit)}</TableCell>
                      <TableCell><Badge className={statusClass(snapshot.status)} variant="secondary">{snapshot.status}</Badge></TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button className="gap-2" onClick={() => editSnapshot(snapshot)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                          <Button className="gap-2" onClick={() => void deleteSnapshot(snapshot)} size="sm" type="button" variant="destructive"><RiDeleteBinLine className="size-4" /> Delete close</Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          <div className="grid gap-3">
            <div>
              <h3 className="font-semibold">Close exceptions</h3>
              <p className="text-sm text-muted-foreground">Review unresolved records before owner approval.</p>
            </div>
            <div className="grid gap-2">
              {(draft.exceptions.length ? draft.exceptions : ["No blocking exceptions"]).map((exception) => (
                <div className="flex items-center gap-3 rounded-2xl bg-muted/50 p-4 text-sm" key={exception}>
                  {draft.exceptions.length ? <RiFileWarningLine className="size-4 text-amber-700" /> : <RiCheckboxCircleLine className="size-4 text-emerald-700" />}
                  <span>{exception}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
