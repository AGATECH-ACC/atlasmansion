"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine,
  RiCheckboxCircleLine,
  RiDeleteBinLine,
  RiEditLine,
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
import { productionPlans } from "@/data/onesystem";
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

type OperationRow = {
  id: string;
  remoteBatchId?: string;
  batchRef: string;
  item: string;
  planDate: string;
  planned: number;
  produced: number;
  transfer: number;
  received: number;
  wastage: number;
  status: "Draft" | "Produced" | "Transfer sent" | "Received" | "Reviewed";
  notes: string;
  updatedAt: string;
};

type OperationDraft = {
  id: string;
  batchRef: string;
  item: string;
  planDate: string;
  planned: string;
  produced: string;
  transfer: string;
  received: string;
  wastage: string;
  status: OperationRow["status"];
  notes: string;
};

const OPERATIONS_STORAGE_KEY = "atlas-maison-operations-control";
const OPERATIONS_ROUTE = "/operations";
const OPERATIONS_SOURCE_TABLES = ["production_plans", "production_batches", "batch_items", "outlet_transfers", "wastage_logs"];

const emptyDraft: OperationDraft = {
  id: "",
  batchRef: "",
  item: "",
  planDate: "2026-06-14",
  planned: "0",
  produced: "0",
  transfer: "0",
  received: "0",
  wastage: "0",
  status: "Draft",
  notes: ""
};

const statuses: OperationRow["status"][] = ["Draft", "Produced", "Transfer sent", "Received", "Reviewed"];

type OperationSyncResult =
  | { ok: true; row: OperationRow; rows: OperationRow[]; status: string }
  | { ok: false; status: string };

type OperationDeleteResult =
  | { ok: true; status: string }
  | { ok: false; status: string };

function seedRows(): OperationRow[] {
  return productionPlans.map((item, index) => ({
    id: `operation-seed-${index + 1}`,
    batchRef: `BATCH-0614-${String(index + 1).padStart(2, "0")}`,
    item: item.item,
    planDate: "2026-06-14",
    planned: item.planned,
    produced: item.produced,
    transfer: item.transfer,
    received: item.transfer,
    wastage: item.wastage,
    status: item.produced >= item.planned ? "Produced" : "Draft",
    notes: "Seed production row",
    updatedAt: "2026-06-14T00:00:00.000Z"
  }));
}

function makeOperationId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `operation-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `operation-${Date.now().toString(36)}`;
}

function numberValue(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function loadLocalOperations() {
  if (typeof window === "undefined") {
    return seedRows();
  }

  const raw = window.localStorage.getItem(OPERATIONS_STORAGE_KEY);

  if (!raw) {
    return seedRows();
  }

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as OperationRow[] : seedRows();
  } catch {
    return seedRows();
  }
}

function saveLocalOperations(rows: OperationRow[]) {
  window.localStorage.setItem(OPERATIONS_STORAGE_KEY, JSON.stringify(rows));
}

function rowToDraft(row: OperationRow): OperationDraft {
  return {
    id: row.id,
    batchRef: row.batchRef,
    item: row.item,
    planDate: row.planDate,
    planned: String(row.planned),
    produced: String(row.produced),
    transfer: String(row.transfer),
    received: String(row.received),
    wastage: String(row.wastage),
    status: row.status,
    notes: row.notes
  };
}

function operationStatus(row: OperationRow) {
  if (row.status === "Reviewed") return "Reviewed";
  if (row.received !== row.transfer) return "Variance";
  if (row.transfer > 0 && row.received === row.transfer) return "Received";
  if (row.produced > 0) return "Produced";
  return "Draft";
}

function statusClass(row: OperationRow) {
  const status = operationStatus(row);

  if (status === "Reviewed" || status === "Received") return "bg-emerald-50 text-emerald-700";
  if (status === "Variance") return "bg-amber-50 text-amber-800";
  if (status === "Produced") return "bg-blue-50 text-blue-700";
  return "bg-muted text-muted-foreground";
}

function operationsSummaryRecord(rows: OperationRow[]): EditableErpRecord {
  const planned = rows.reduce((sum, row) => sum + row.planned, 0);
  const produced = rows.reduce((sum, row) => sum + row.produced, 0);
  const variances = rows.filter((row) => row.received !== row.transfer).length;
  const latest = rows[0];

  return {
    id: "OPERATIONS-CONTROL",
    title: latest?.item ?? "Production board",
    subtitle: `${produced}/${planned} produced, ${variances} transfer variances`,
    status: variances ? "Review" : rows.every((row) => row.status === "Reviewed") ? "Reviewed" : "Active",
    owner: variances ? "Manager" : "Staff",
    nextAction: variances ? "Review transfer variance" : "Log production and transfer",
    editableBy: "Manager",
    lockState: "Reviewed day locks after manager sign-off",
    amount: `${produced} pcs`,
    updatedAt: new Date().toISOString(),
    source: "admin"
  };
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

export function OperationsControlConsole() {
  const [rows, setRows] = useState<OperationRow[]>(() => seedRows());
  const [draft, setDraft] = useState<OperationDraft>(emptyDraft);
  const [formOpen, setFormOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase operations sync ready" : "Local operations board active");

  useEffect(() => {
    const localRows = loadLocalOperations();
    setRows(localRows);
    publishOperations(localRows);
  }, []);

  const totals = useMemo(() => ({
    planned: rows.reduce((sum, row) => sum + row.planned, 0),
    produced: rows.reduce((sum, row) => sum + row.produced, 0),
    transfer: rows.reduce((sum, row) => sum + row.transfer, 0),
    wastage: rows.reduce((sum, row) => sum + row.wastage, 0),
    variances: rows.filter((row) => row.received !== row.transfer).length
  }), [rows]);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();

    if (!needle) return rows;

    return rows.filter((row) =>
      [row.batchRef, row.item, row.status, operationStatus(row), row.notes]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [query, rows]);

  function publishOperations(nextRows: OperationRow[]) {
    const records = loadLocalErpRecords(OPERATIONS_ROUTE, []);
    const record = operationsSummaryRecord(nextRows);
    const merged = [record, ...records.filter((item) => item.id !== record.id)];
    saveLocalErpRecords(OPERATIONS_ROUTE, merged);
    return record;
  }

  function persist(nextRows: OperationRow[], status: string) {
    setRows(nextRows);
    saveLocalOperations(nextRows);
    publishOperations(nextRows);
    setSyncStatus(status);
  }

  function updateDraft(field: keyof OperationDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  async function syncOperationRow(row: OperationRow, nextRows: OperationRow[], successStatus = "Production row saved to Supabase"): Promise<OperationSyncResult> {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      return { ok: false, status: "Production row not saved. Add Supabase env to sync." };
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      return { ok: false, status: "Production row not saved. Sign in for Supabase sync." };
    }

    const { data: product, error: productError } = await supabase
      .from("products")
      .upsert({ name: row.item, sku: row.item.toLowerCase().replace(/[^a-z0-9]+/g, "-"), active: true }, { onConflict: "name" })
      .select()
      .single();

    if (productError || !product) {
      return { ok: false, status: "Production row not saved. Supabase products write failed." };
    }

    const { data: existingBatch } = row.remoteBatchId
      ? await supabase
        .from("production_batches")
        .select("id,production_plan_id")
        .eq("id", row.remoteBatchId)
        .maybeSingle()
      : await supabase
        .from("production_batches")
        .select("id,production_plan_id")
        .eq("batch_ref", row.batchRef)
        .maybeSingle();

    const planStatus: "approved" | "draft" = row.status === "Reviewed" ? "approved" : "draft";
    const planPayload = {
      plan_date: row.planDate,
      outlet_id: null,
      status: planStatus
    };
    const { data: plan, error: planError } = existingBatch?.production_plan_id
      ? await supabase
        .from("production_plans")
        .update(planPayload)
        .eq("id", existingBatch.production_plan_id)
        .select()
        .single()
      : await supabase
        .from("production_plans")
        .insert(planPayload)
        .select()
        .single();

    if (planError || !plan) {
      return { ok: false, status: "Production row not saved. Supabase production_plans write failed." };
    }

    const { data: batch, error: batchError } = await supabase
      .from("production_batches")
      .upsert({
        production_plan_id: plan.id,
        batch_ref: row.batchRef,
        notes: row.notes
      }, { onConflict: "batch_ref" })
      .select()
      .single();

    if (batchError || !batch) {
      return { ok: false, status: "Production row not saved. Supabase production_batches write failed." };
    }

    const batchItemsDelete = await supabase.from("batch_items").delete().eq("production_batch_id", batch.id);

    if (batchItemsDelete.error) {
      return { ok: false, status: "Production row not saved. Supabase batch_items reset failed." };
    }

    const batchItemsInsert = await supabase.from("batch_items").insert({
      production_batch_id: batch.id,
      product_id: product.id,
      planned_quantity: row.planned,
      produced_quantity: row.produced,
      transfer_quantity: row.transfer
    });

    if (batchItemsInsert.error) {
      return { ok: false, status: "Production row not saved. Supabase batch_items write failed." };
    }

    const { data: outlets, error: outletsError } = await supabase.from("outlets").select("*");
    if (outletsError) {
      return { ok: false, status: "Production row not saved. Supabase outlets lookup failed." };
    }

    const mainOutlet = (outlets ?? []).find((outlet) => outlet.name === "Main Outlet");
    const kioskOutlet = (outlets ?? []).find((outlet) => outlet.name === "Eco Botanic Kiosk");

    if (row.transfer > 0 && (!mainOutlet || !kioskOutlet)) {
      return { ok: false, status: "Production row not saved. Supabase transfer outlets are missing." };
    }

    if (row.transfer > 0 && mainOutlet && kioskOutlet) {
      const transferResult = await supabase.from("outlet_transfers").upsert({
        transfer_ref: `${row.batchRef}-ECO`,
        from_outlet_id: mainOutlet.id,
        to_outlet_id: kioskOutlet.id,
        status: row.received === row.transfer ? "received" : "variance",
        sent_at: new Date().toISOString(),
        received_at: row.received > 0 ? new Date().toISOString() : null
      }, { onConflict: "transfer_ref" });

      if (transferResult.error) {
        return { ok: false, status: "Production row not saved. Supabase outlet transfer write failed." };
      }
    }

    const wastageDelete = await supabase
      .from("wastage_logs")
      .delete()
      .eq("log_date", row.planDate)
      .eq("product_id", product.id);

    if (wastageDelete.error) {
      return { ok: false, status: "Production row not saved. Supabase wastage reset failed." };
    }

    if (row.wastage > 0) {
      const wastageInsert = await supabase.from("wastage_logs").insert({
        outlet_id: mainOutlet?.id ?? null,
        product_id: product.id,
        log_date: row.planDate,
        quantity: row.wastage,
        reason: row.notes || "Production wastage"
      });

      if (wastageInsert.error) {
        return { ok: false, status: "Production row not saved. Supabase wastage write failed." };
      }
    }

    const syncedRow = { ...row, remoteBatchId: batch.id };
    const syncedRows = nextRows.map((item) => (item.id === row.id ? syncedRow : item));
    const record = operationsSummaryRecord(syncedRows);
    const erpResult = await upsertSupabaseErpRecord(supabase, OPERATIONS_ROUTE, record, OPERATIONS_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, OPERATIONS_ROUTE, "production_row_saved", record, OPERATIONS_SOURCE_TABLES);
    }

    return {
      ok: true,
      row: syncedRow,
      rows: syncedRows,
      status: erpResult.ok ? successStatus : `${successStatus}. Route summary pending: ${erpResult.status}`
    };
  }

  async function saveProductionRow() {
    const now = new Date().toISOString();
    const row: OperationRow = {
      id: draft.id || makeOperationId(),
      batchRef: draft.batchRef.trim() || `BATCH-${new Date().toISOString().slice(5, 10).replace("-", "")}-${String(rows.length + 1).padStart(2, "0")}`,
      item: draft.item.trim() || "Untitled production item",
      planDate: draft.planDate,
      planned: numberValue(draft.planned),
      produced: numberValue(draft.produced),
      transfer: numberValue(draft.transfer),
      received: numberValue(draft.received),
      wastage: numberValue(draft.wastage),
      status: draft.status,
      notes: draft.notes,
      updatedAt: now
    };
    const nextRows = draft.id
      ? rows.map((item) => (item.id === draft.id ? row : item))
      : [row, ...rows];

    setSyncStatus("Saving production row to Supabase...");
    const result = await syncOperationRow(row, nextRows);

    if (!result.ok) {
      setSyncStatus(result.status);
      return;
    }

    persist(result.rows, result.status);
    setDraft(emptyDraft);
    setFormOpen(false);
  }

  function editRow(row: OperationRow) {
    setDraft(rowToDraft(row));
    setFormOpen(true);
  }

  function openCreateProduction() {
    setDraft(emptyDraft);
    setFormOpen(true);
  }

  function closeProductionForm() {
    setFormOpen(false);
    setDraft(emptyDraft);
  }

  async function sendTransfer(row: OperationRow) {
    const nextRow: OperationRow = {
      ...row,
      status: row.received === row.transfer ? "Received" : "Transfer sent",
      notes: row.received === row.transfer ? "Kiosk receiving matched transfer" : "Transfer sent, receiving variance needs review",
      updatedAt: new Date().toISOString()
    };
    const nextRows = rows.map((item) => (item.id === row.id ? nextRow : item));
    setSyncStatus("Saving transfer status to Supabase...");
    const result = await syncOperationRow(nextRow, nextRows, "Transfer status saved to Supabase");

    if (!result.ok) {
      setSyncStatus(result.status.replace("Production row not saved", "Transfer status not saved"));
      return;
    }

    persist(result.rows, result.status);
  }

  async function reviewDay() {
    const nextRows: OperationRow[] = rows.map((row) => ({
      ...row,
      status: "Reviewed" as const,
      updatedAt: new Date().toISOString()
    }));
    let syncedRows: OperationRow[] = nextRows;
    setSyncStatus("Saving production review to Supabase...");

    for (const row of nextRows) {
      const result = await syncOperationRow(row, syncedRows, "Production day reviewed in Supabase");

      if (!result.ok) {
        setSyncStatus(result.status.replace("Production row not saved", "Production review not saved"));
        return;
      }

      syncedRows = result.rows;
    }

    persist(syncedRows, "Production day reviewed in Supabase");
  }

  async function syncDeleteOperationRow(row: OperationRow, nextRows: OperationRow[]): Promise<OperationDeleteResult> {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      return { ok: false, status: "Production row not deleted. Add Supabase env to sync delete." };
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      return { ok: false, status: "Production row not deleted. Sign in for Supabase delete." };
    }

    const batchDelete = row.remoteBatchId
      ? await supabase.from("production_batches").delete().eq("id", row.remoteBatchId)
      : await supabase.from("production_batches").delete().eq("batch_ref", row.batchRef);

    if (batchDelete.error) {
      return { ok: false, status: "Production row not deleted. Supabase batch delete failed." };
    }

    const transferDelete = await supabase.from("outlet_transfers").delete().eq("transfer_ref", `${row.batchRef}-ECO`);

    if (transferDelete.error) {
      return { ok: false, status: "Production row not deleted. Supabase transfer delete failed." };
    }

    if (row.wastage > 0) {
      let wastageDelete = supabase
        .from("wastage_logs")
        .delete()
        .eq("log_date", row.planDate)
        .eq("quantity", row.wastage)
        .eq("reason", row.notes || "Production wastage");

      const { data: product } = await supabase.from("products").select("id").eq("name", row.item).maybeSingle();

      if (product?.id) {
        wastageDelete = wastageDelete.eq("product_id", product.id);
      }

      const wastageResult = await wastageDelete;

      if (wastageResult.error) {
        return { ok: false, status: "Production row not deleted. Supabase wastage delete failed." };
      }
    }

    const nextRecord = operationsSummaryRecord(nextRows);
    const erpResult = nextRows.length
      ? await upsertSupabaseErpRecord(supabase, OPERATIONS_ROUTE, nextRecord, OPERATIONS_SOURCE_TABLES)
      : await deleteSupabaseErpRecord(supabase, nextRecord.id);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, OPERATIONS_ROUTE, "production_row_deleted", nextRecord, OPERATIONS_SOURCE_TABLES);
    }

    return {
      ok: true,
      status: erpResult.ok ? "Production row deleted from Supabase" : `Production row deleted from Supabase. Route summary pending: ${erpResult.status}`
    };
  }

  async function deleteRow(row: OperationRow) {
    if (!(await confirmDestructiveAction({ itemName: `production row ${row.batchRef}` }))) return;

    const nextRows = rows.filter((item) => item.id !== row.id);
    setSyncStatus("Deleting production row from Supabase...");
    const result = await syncDeleteOperationRow(row, nextRows);

    if (!result.ok) {
      setSyncStatus(result.status);
      return;
    }

    persist(nextRows, result.status);
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="operations-control-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>Operations Control Console</CardTitle>
            <CardDescription>
              Log production, kiosk transfers, receiving variances and wastage from the Operations module.
            </CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 md:grid-cols-5">
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Planned</p>
            <p className="text-3xl font-semibold">{totals.planned}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Produced</p>
            <p className="text-3xl font-semibold text-emerald-600">{totals.produced}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Transferred</p>
            <p className="text-3xl font-semibold">{totals.transfer}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Wastage</p>
            <p className="text-3xl font-semibold text-amber-700">{totals.wastage}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Variances</p>
            <p className="text-3xl font-semibold text-amber-700">{totals.variances}</p>
          </div>
        </section>

        <FormDialog
          badge={draft.id ? "Edit production" : "Add production"}
          closeLabel="Close production form"
          description="Log planned quantity, produced quantity, transfers, receiving and wastage."
          onClose={closeProductionForm}
          open={formOpen}
          title={draft.id ? "Edit Production" : "Add Production"}
        >
          <section className="grid gap-3 rounded-2xl border bg-background p-4 md:grid-cols-2 xl:grid-cols-6">
            <Input aria-label="Batch reference" onChange={(event) => updateDraft("batchRef", event.target.value)} placeholder="Batch ref" value={draft.batchRef} />
            <Input aria-label="Production item" onChange={(event) => updateDraft("item", event.target.value)} placeholder="Item" value={draft.item} />
            <Input aria-label="Plan date" onChange={(event) => updateDraft("planDate", event.target.value)} placeholder="YYYY-MM-DD" value={draft.planDate} />
            <Input aria-label="Planned quantity" onChange={(event) => updateDraft("planned", event.target.value)} placeholder="Planned" value={draft.planned} />
            <Input aria-label="Produced quantity" onChange={(event) => updateDraft("produced", event.target.value)} placeholder="Produced" value={draft.produced} />
            <Input aria-label="Kiosk transfer quantity" onChange={(event) => updateDraft("transfer", event.target.value)} placeholder="Transfer" value={draft.transfer} />
            <Input aria-label="Kiosk received quantity" onChange={(event) => updateDraft("received", event.target.value)} placeholder="Received" value={draft.received} />
            <Input aria-label="Wastage quantity" onChange={(event) => updateDraft("wastage", event.target.value)} placeholder="Wastage" value={draft.wastage} />
            <NativeSelect label="Production status" onChange={(value) => updateDraft("status", value as OperationRow["status"])} value={draft.status}>
              {statuses.map((status) => <option key={status}>{status}</option>)}
            </NativeSelect>
            <Textarea
              aria-label="Production notes"
              className="min-h-9 xl:col-span-2"
              onChange={(event) => updateDraft("notes", event.target.value)}
              placeholder="Notes"
              value={draft.notes}
            />
            <div className="flex flex-wrap gap-2 xl:col-span-6">
              <Button className="gap-2" onClick={() => void saveProductionRow()} type="button">
                {draft.id ? <RiSave3Line className="size-4" /> : <RiAddLine className="size-4" />}
                {draft.id ? "Save production" : "Add production"}
              </Button>
              <Button onClick={closeProductionForm} type="button" variant="outline">Cancel</Button>
            </div>
          </section>
        </FormDialog>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold">Daily production board</h3>
            <p className="text-sm text-muted-foreground">Every row can be edited, transferred, reviewed or removed.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button className="gap-2" onClick={openCreateProduction} type="button">
              <RiAddLine className="size-4" />
              Add production
            </Button>
            <Input
              aria-label="Search production"
              className="h-9 sm:w-64"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search production"
              value={query}
            />
            <Button className="gap-2" onClick={() => void reviewDay()} type="button" variant="outline">
              <RiCheckboxCircleLine className="size-4" />
              Review day
            </Button>
          </div>
        </div>

        <div className="grid gap-3 md:hidden">
          {filteredRows.map((row) => (
            <div className="rounded-2xl border bg-background p-4" key={`mobile-${row.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{row.item}</div>
                  <p className="text-xs text-muted-foreground">{row.batchRef} - {row.planDate}</p>
                </div>
                <Badge className={statusClass(row)} variant="secondary">{operationStatus(row)}</Badge>
              </div>
              <div className="mt-3 grid gap-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Plan</span><span>{row.planned}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Produced</span><span>{row.produced}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Transfer / Received</span><span>{row.transfer} / {row.received}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Wastage</span><span>{row.wastage}</span></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => editRow(row)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                <Button onClick={() => void sendTransfer(row)} size="sm" type="button" variant="outline"><RiTruckLine className="size-4" /> Transfer</Button>
                <Button className="text-destructive" onClick={() => void deleteRow(row)} size="sm" type="button" variant="outline"><RiDeleteBinLine className="size-4" /> Delete</Button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden rounded-2xl border bg-background md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Batch</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Produced</TableHead>
                <TableHead>Transfer</TableHead>
                <TableHead>Wastage</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-normal">
                    <div className="font-medium">{row.item}</div>
                    <p className="text-xs text-muted-foreground">{row.batchRef} - {row.planDate}</p>
                  </TableCell>
                  <TableCell>{row.planned}</TableCell>
                  <TableCell>{row.produced}</TableCell>
                  <TableCell>{row.transfer} / {row.received}</TableCell>
                  <TableCell>{row.wastage}</TableCell>
                  <TableCell><Badge className={statusClass(row)} variant="secondary">{operationStatus(row)}</Badge></TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button onClick={() => editRow(row)} size="sm" type="button" variant="outline">
                        <RiEditLine className="size-4" />
                        Edit
                      </Button>
                      <Button onClick={() => void sendTransfer(row)} size="sm" type="button" variant="outline">
                        <RiTruckLine className="size-4" />
                        Transfer
                      </Button>
                      <Button className="text-destructive" onClick={() => void deleteRow(row)} size="sm" type="button" variant="outline">
                        <RiDeleteBinLine className="size-4" />
                      </Button>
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
