"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine,
  RiDeleteBinLine,
  RiEditLine,
  RiSave3Line,
  RiShoppingBasket2Line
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
import { inventoryItems } from "@/data/onesystem";
import {
  type EditableErpRecord,
  getSupabaseSession,
  loadLocalErpRecords,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";

type InventoryRow = {
  id: string;
  remoteId?: string;
  name: string;
  category: string;
  supplier: string;
  onHand: number;
  unit: string;
  reorderAt: number;
  lastMovement: string;
  purchaseRequested: boolean;
  updatedAt: string;
};

type InventoryDraft = {
  id: string;
  name: string;
  category: string;
  supplier: string;
  quantity: string;
  unit: string;
  reorderAt: string;
  movementType: string;
  notes: string;
};

const INVENTORY_STORAGE_KEY = "atlas-maison-inventory-control";
const INVENTORY_ROUTE = "/inventory";
const INVENTORY_SOURCE_TABLES = ["inventory_items", "stock_counts", "inventory_movements", "suppliers", "supplier_bills"];

const emptyDraft: InventoryDraft = {
  id: "",
  name: "",
  category: "Ingredients",
  supplier: "",
  quantity: "0",
  unit: "kg",
  reorderAt: "0",
  movementType: "stock_count",
  notes: ""
};

const movementTypes = [
  { value: "stock_count", label: "Stock count" },
  { value: "purchase_request", label: "Purchase request" },
  { value: "adjustment", label: "Adjustment" },
  { value: "wastage", label: "Wastage" }
];

function seedRows(): InventoryRow[] {
  return inventoryItems.map((item, index) => ({
    id: `inventory-seed-${index + 1}`,
    name: item.name,
    category: item.category,
    supplier: item.supplier,
    onHand: item.onHand,
    unit: item.unit,
    reorderAt: item.reorderAt,
    lastMovement: "Seed count",
    purchaseRequested: item.onHand < item.reorderAt,
    updatedAt: "2026-06-14T00:00:00.000Z"
  }));
}

function makeInventoryId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `inventory-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `inventory-${Date.now().toString(36)}`;
}

function numberValue(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function stockStatus(row: InventoryRow) {
  if (row.purchaseRequested) return "Purchase requested";
  if (row.onHand < row.reorderAt) return "Reorder";
  return "Healthy";
}

function statusClass(row: InventoryRow) {
  const status = stockStatus(row);

  if (status === "Healthy") return "bg-emerald-50 text-emerald-700";
  if (status === "Purchase requested") return "bg-blue-50 text-blue-700";
  return "bg-amber-50 text-amber-800";
}

function loadLocalInventory() {
  if (typeof window === "undefined") {
    return seedRows();
  }

  const raw = window.localStorage.getItem(INVENTORY_STORAGE_KEY);

  if (!raw) {
    return seedRows();
  }

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as InventoryRow[] : seedRows();
  } catch {
    return seedRows();
  }
}

function saveLocalInventory(rows: InventoryRow[]) {
  window.localStorage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(rows));
}

function rowToDraft(row: InventoryRow): InventoryDraft {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    supplier: row.supplier,
    quantity: String(row.onHand),
    unit: row.unit,
    reorderAt: String(row.reorderAt),
    movementType: "stock_count",
    notes: row.lastMovement
  };
}

function inventorySummaryRecord(rows: InventoryRow[]): EditableErpRecord {
  const lowStock = rows.filter((row) => row.onHand < row.reorderAt);
  const purchaseRequests = rows.filter((row) => row.purchaseRequested);
  const topItem = purchaseRequests[0] ?? lowStock[0] ?? rows[0];

  return {
    id: "INVENTORY-CONTROL",
    title: topItem?.name ?? "Inventory control",
    subtitle: `${rows.length} items, ${lowStock.length} below reorder, ${purchaseRequests.length} purchase requests`,
    status: lowStock.length ? "Review" : "Active",
    owner: lowStock.length ? "Manager" : "Staff",
    nextAction: lowStock.length ? "Create purchase request" : "Maintain stock counts",
    editableBy: "Manager",
    lockState: "Counts remain auditable",
    amount: `${lowStock.length} low stock`,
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

export function InventoryControlConsole() {
  const [rows, setRows] = useState<InventoryRow[]>(() => seedRows());
  const [draft, setDraft] = useState<InventoryDraft>(emptyDraft);
  const [formOpen, setFormOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase inventory sync ready" : "Local inventory workspace active");

  useEffect(() => {
    const localRows = loadLocalInventory();
    setRows(localRows);

    async function loadRemoteInventory() {
      const supabase = createBrowserSupabaseClient();

      if (!supabase) return;

      const session = await getSupabaseSession(supabase);

      if (!session) {
        setSyncStatus("Local inventory workspace active. Sign in for Supabase sync.");
        return;
      }

      const { data: remoteItems, error: itemError } = await supabase
        .from("inventory_items")
        .select("*")
        .eq("active", true)
        .order("name");

      if (itemError) {
        setSyncStatus("Local inventory workspace active. Apply inventory schema/RLS.");
        return;
      }

      if (!remoteItems?.length) {
        setSyncStatus("Supabase ready. First stock count will sync.");
        return;
      }

      const itemIds = remoteItems.map((item) => item.id);
      const { data: counts } = await supabase
        .from("stock_counts")
        .select("*")
        .in("inventory_item_id", itemIds)
        .order("counted_at", { ascending: false });

      const latestCountByItem = new Map<string, { quantity: number; counted_at: string }>();

      for (const count of counts ?? []) {
        if (!latestCountByItem.has(count.inventory_item_id)) {
          latestCountByItem.set(count.inventory_item_id, {
            quantity: Number(count.quantity),
            counted_at: count.counted_at
          });
        }
      }

      const remoteRows: InventoryRow[] = remoteItems.map((item) => {
        const latest = latestCountByItem.get(item.id);

        return {
          id: item.id,
          remoteId: item.id,
          name: item.name,
          category: item.category,
          supplier: "Supabase supplier",
          onHand: latest?.quantity ?? 0,
          unit: item.unit,
          reorderAt: Number(item.reorder_level),
          lastMovement: latest ? "Supabase stock count" : "No count yet",
          purchaseRequested: (latest?.quantity ?? 0) < Number(item.reorder_level),
          updatedAt: latest?.counted_at ?? item.created_at
        };
      });

      setRows(remoteRows);
      saveLocalInventory(remoteRows);
      publishInventory(remoteRows);
      setSyncStatus("Inventory loaded from Supabase");
    }

    void loadRemoteInventory();
  }, []);

  const totals = useMemo(() => {
    const lowStock = rows.filter((row) => row.onHand < row.reorderAt).length;
    const purchaseRequests = rows.filter((row) => row.purchaseRequested).length;
    const healthy = rows.length - lowStock;

    return { lowStock, purchaseRequests, healthy };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();

    if (!needle) return rows;

    return rows.filter((row) =>
      [row.name, row.category, row.supplier, row.unit, stockStatus(row)]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [query, rows]);

  function publishInventory(nextRows: InventoryRow[]) {
    const records = loadLocalErpRecords(INVENTORY_ROUTE, []);
    const record = inventorySummaryRecord(nextRows);
    const merged = [record, ...records.filter((item) => item.id !== record.id)];
    saveLocalErpRecords(INVENTORY_ROUTE, merged);
    return record;
  }

  function persist(nextRows: InventoryRow[], status: string) {
    setRows(nextRows);
    saveLocalInventory(nextRows);
    publishInventory(nextRows);
    setSyncStatus(status);
  }

  function updateDraft(field: keyof InventoryDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  async function syncInventoryRow(row: InventoryRow, nextRows: InventoryRow[], movementType: string) {
    const supabase = createBrowserSupabaseClient();
    const fail = (status: string) => {
      setSyncStatus(status);
      return { ok: false, row, rows: nextRows, status };
    };

    if (!supabase) {
      return fail("Stock count not saved. Add Supabase env to sync.");
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      return fail("Stock count not saved. Sign in for Supabase sync.");
    }

    const { data: supplier, error: supplierError } = await supabase
      .from("suppliers")
      .upsert({ name: row.supplier || "Unassigned supplier", category: row.category, active: true }, { onConflict: "name" })
      .select()
      .single();

    if (supplierError) {
      return fail(`Stock count not saved. Supabase suppliers write failed: ${supplierError.message}`);
    }

    const { data: item, error: itemError } = await supabase
      .from("inventory_items")
      .upsert({
        name: row.name,
        category: row.category,
        unit: row.unit,
        reorder_level: row.reorderAt,
        supplier_id: supplier?.id ?? null,
        active: true
      }, { onConflict: "name" })
      .select()
      .single();

    if (itemError || !item) {
      return fail(`Stock count not saved. Supabase inventory_items write failed: ${itemError?.message ?? "No inventory item row returned."}`);
    }

    const stockDelete = await supabase.from("stock_counts").delete().eq("inventory_item_id", item.id);

    if (stockDelete.error) {
      return fail(`Stock count not saved. Supabase stock_counts delete failed: ${stockDelete.error.message}`);
    }

    const stockInsert = await supabase.from("stock_counts").insert({
      inventory_item_id: item.id,
      outlet_id: null,
      quantity: row.onHand,
      notes: row.lastMovement
    });

    if (stockInsert.error) {
      return fail(`Stock count not saved. Supabase stock_counts write failed: ${stockInsert.error.message}`);
    }

    const movementReferenceType = movementType === "purchase_request" ? "supplier_purchase" : movementType;
    const movementDelete = await supabase
      .from("inventory_movements")
      .delete()
      .eq("inventory_item_id", item.id)
      .eq("reference_type", movementReferenceType);

    if (movementDelete.error) {
      return fail(`Stock count not saved. Supabase inventory_movements delete failed: ${movementDelete.error.message}`);
    }

    const movementInsert = await supabase.from("inventory_movements").insert({
      inventory_item_id: item.id,
      outlet_id: null,
      movement_type: movementType,
      quantity: row.onHand,
      reference_type: movementReferenceType,
      reference_id: null
    });

    if (movementInsert.error) {
      return fail(`Stock count not saved. Supabase inventory_movements write failed: ${movementInsert.error.message}`);
    }

    const syncedRow = { ...row, id: item.id, remoteId: item.id };
    const syncedRows = nextRows.some((current) => current.id === row.id)
      ? nextRows.map((current) => (current.id === row.id ? syncedRow : current))
      : [syncedRow, ...nextRows.filter((current) => current.remoteId !== syncedRow.remoteId)];
    const record = inventorySummaryRecord(syncedRows);
    const erpResult = await upsertSupabaseErpRecord(supabase, INVENTORY_ROUTE, record, INVENTORY_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, INVENTORY_ROUTE, "inventory_count_saved", record, INVENTORY_SOURCE_TABLES);
    }

    const status = erpResult.ok ? "Stock count saved to Supabase" : `Stock count saved to Supabase. Route summary pending: ${erpResult.status}`;
    setSyncStatus(status);
    return { ok: true, row: syncedRow, rows: syncedRows, status };
  }

  async function saveCount() {
    const now = new Date().toISOString();
    const quantity = numberValue(draft.quantity);
    const reorderAt = numberValue(draft.reorderAt);
    const existingRow = rows.find((row) => row.id === draft.id);
    const nextRow: InventoryRow = {
      id: draft.id || makeInventoryId(),
      remoteId: existingRow?.remoteId,
      name: draft.name.trim() || "Untitled item",
      category: draft.category.trim() || "Ingredients",
      supplier: draft.supplier.trim() || "Unassigned supplier",
      onHand: quantity,
      unit: draft.unit.trim() || "pcs",
      reorderAt,
      lastMovement: draft.notes.trim() || movementTypes.find((item) => item.value === draft.movementType)?.label || "Stock count",
      purchaseRequested: draft.movementType === "purchase_request" || quantity < reorderAt,
      updatedAt: now
    };
    const nextRows = draft.id
      ? rows.map((row) => (row.id === draft.id ? nextRow : row))
      : [nextRow, ...rows];
    setSyncStatus("Saving stock count to Supabase...");
    const result = await syncInventoryRow(nextRow, nextRows, draft.movementType);

    if (!result.ok) {
      return;
    }

    persist(result.rows, result.status);
    setDraft(emptyDraft);
    setFormOpen(false);
  }

  function editRow(row: InventoryRow) {
    setDraft(rowToDraft(row));
    setFormOpen(true);
  }

  function openCreateCount() {
    setDraft(emptyDraft);
    setFormOpen(true);
  }

  function closeCountForm() {
    setFormOpen(false);
    setDraft(emptyDraft);
  }

  async function requestPurchase(row: InventoryRow) {
    const nextRow = {
      ...row,
      purchaseRequested: true,
      lastMovement: `Purchase request for ${Math.max(row.reorderAt - row.onHand, 0)} ${row.unit}`,
      updatedAt: new Date().toISOString()
    };
    const nextRows = rows.map((item) => (item.id === row.id ? nextRow : item));
    setSyncStatus("Saving purchase request to Supabase...");

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session) {
      setSyncStatus("Purchase request not saved. Sign in for Supabase sync.");
      return;
    }

    if (!row.remoteId) {
      setSyncStatus("Purchase request not saved. Supabase inventory item was not found.");
      return;
    }

    const movementResult = await supabase.from("inventory_movements").insert({
      inventory_item_id: row.remoteId,
      outlet_id: null,
      movement_type: "purchase_request",
      quantity: Math.max(row.reorderAt - row.onHand, 0),
      reference_type: "supplier_purchase",
      reference_id: null
    });

    if (movementResult.error) {
      setSyncStatus(`Purchase request not saved. Supabase inventory_movements write failed: ${movementResult.error.message}`);
      return;
    }

    const record = inventorySummaryRecord(nextRows);
    const erpResult = await upsertSupabaseErpRecord(supabase, INVENTORY_ROUTE, record, INVENTORY_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, INVENTORY_ROUTE, "inventory_purchase_requested", record, INVENTORY_SOURCE_TABLES);
    }

    persist(nextRows, erpResult.ok ? "Purchase request saved to Supabase" : `Purchase request saved to Supabase. Route summary pending: ${erpResult.status}`);
  }

  async function deleteRow(row: InventoryRow) {
    if (!(await confirmDestructiveAction({ action: "archive", itemName: `inventory item ${row.name}` }))) return;

    const nextRows = rows.filter((item) => item.id !== row.id);
    setSyncStatus("Archiving inventory item in Supabase...");

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session) {
      setSyncStatus("Inventory item not archived. Sign in for Supabase sync.");
      return;
    }

    if (!row.remoteId) {
      setSyncStatus("Inventory item not archived. Supabase inventory item was not found.");
      return;
    }

    const itemResult = await supabase.from("inventory_items").update({ active: false }).eq("id", row.remoteId);

    if (itemResult.error) {
      setSyncStatus(`Inventory item not archived. Supabase inventory_items update failed: ${itemResult.error.message}`);
      return;
    }

    const record = inventorySummaryRecord(nextRows);
    const erpResult = await upsertSupabaseErpRecord(supabase, INVENTORY_ROUTE, record, INVENTORY_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, INVENTORY_ROUTE, "inventory_item_archived", record, INVENTORY_SOURCE_TABLES);
    }

    persist(nextRows, erpResult.ok ? "Inventory item archived in Supabase" : `Inventory item archived in Supabase. Route summary pending: ${erpResult.status}`);
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="inventory-control-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>Inventory Control Console</CardTitle>
            <CardDescription>
              Count stock, update reorder levels, request purchases and keep the Command Center inventory queue current.
            </CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 md:grid-cols-4">
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Tracked Items</p>
            <p className="text-3xl font-semibold">{rows.length}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Low Stock</p>
            <p className="text-3xl font-semibold text-amber-700">{totals.lowStock}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Purchase Requests</p>
            <p className="text-3xl font-semibold">{totals.purchaseRequests}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Healthy Items</p>
            <p className="text-3xl font-semibold text-emerald-600">{totals.healthy}</p>
          </div>
        </section>

        <FormDialog
          badge={draft.id ? "Edit stock count" : "Add stock count"}
          closeLabel="Close stock count form"
          description="Count stock, set reorder levels, attach supplier context and publish inventory changes."
          onClose={closeCountForm}
          open={formOpen}
          title={draft.id ? "Edit Stock Count" : "Add Stock Count"}
        >
          <section className="grid gap-3 rounded-2xl border bg-background p-4 md:grid-cols-2 xl:grid-cols-6">
            <Input aria-label="Inventory item name" onChange={(event) => updateDraft("name", event.target.value)} placeholder="Item name" value={draft.name} />
            <Input aria-label="Inventory category" onChange={(event) => updateDraft("category", event.target.value)} placeholder="Category" value={draft.category} />
            <Input aria-label="Inventory supplier" onChange={(event) => updateDraft("supplier", event.target.value)} placeholder="Supplier" value={draft.supplier} />
            <Input aria-label="Stock quantity" onChange={(event) => updateDraft("quantity", event.target.value)} placeholder="Quantity" value={draft.quantity} />
            <Input aria-label="Inventory unit" onChange={(event) => updateDraft("unit", event.target.value)} placeholder="Unit" value={draft.unit} />
            <Input aria-label="Reorder level" onChange={(event) => updateDraft("reorderAt", event.target.value)} placeholder="Reorder level" value={draft.reorderAt} />
            <NativeSelect label="Movement type" onChange={(value) => updateDraft("movementType", value)} value={draft.movementType}>
              {movementTypes.map((movement) => (
                <option key={movement.value} value={movement.value}>{movement.label}</option>
              ))}
            </NativeSelect>
            <Textarea
              aria-label="Inventory notes"
              className="min-h-9 xl:col-span-4"
              onChange={(event) => updateDraft("notes", event.target.value)}
              placeholder="Count notes or purchase reason"
              value={draft.notes}
            />
            <div className="flex flex-wrap gap-2 xl:col-span-6">
              <Button className="gap-2" onClick={() => void saveCount()} type="button">
                {draft.id ? <RiSave3Line className="size-4" /> : <RiAddLine className="size-4" />}
                {draft.id ? "Save count" : "Add count"}
              </Button>
              <Button onClick={closeCountForm} type="button" variant="outline">Cancel</Button>
            </div>
          </section>
        </FormDialog>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold">Stock list</h3>
            <p className="text-sm text-muted-foreground">Every row can be counted, reordered, requested or archived.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button className="gap-2" onClick={openCreateCount} type="button">
              <RiAddLine className="size-4" />
              Add count
            </Button>
            <Input
              aria-label="Search inventory"
              className="h-9 sm:w-72"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search inventory"
              value={query}
            />
          </div>
        </div>

        <div className="grid gap-3 md:hidden">
          {filteredRows.map((row) => (
            <div className="rounded-2xl border bg-background p-4" key={`mobile-${row.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{row.name}</div>
                  <p className="text-xs text-muted-foreground">{row.category} - {row.supplier}</p>
                </div>
                <Badge className={statusClass(row)} variant="secondary">{stockStatus(row)}</Badge>
              </div>
              <div className="mt-3 grid gap-2 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">On hand</span>
                  <span className="font-medium">{row.onHand} {row.unit}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Reorder</span>
                  <span>{row.reorderAt} {row.unit}</span>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => editRow(row)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Count</Button>
                <Button onClick={() => void requestPurchase(row)} size="sm" type="button" variant="outline"><RiShoppingBasket2Line className="size-4" /> Request</Button>
                <Button className="text-destructive" onClick={() => void deleteRow(row)} size="sm" type="button" variant="outline"><RiDeleteBinLine className="size-4" /> Delete</Button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden rounded-2xl border bg-background md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>On Hand</TableHead>
                <TableHead>Reorder</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last Movement</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-normal">
                    <div className="font-medium">{row.name}</div>
                    <p className="text-xs text-muted-foreground">{row.category} - {row.supplier}</p>
                  </TableCell>
                  <TableCell>{row.onHand} {row.unit}</TableCell>
                  <TableCell>{row.reorderAt} {row.unit}</TableCell>
                  <TableCell><Badge className={statusClass(row)} variant="secondary">{stockStatus(row)}</Badge></TableCell>
                  <TableCell className="max-w-60 whitespace-normal text-sm text-muted-foreground">{row.lastMovement}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button onClick={() => editRow(row)} size="sm" type="button" variant="outline">
                        <RiEditLine className="size-4" />
                        Count
                      </Button>
                      <Button onClick={() => void requestPurchase(row)} size="sm" type="button" variant="outline">
                        <RiShoppingBasket2Line className="size-4" />
                        Request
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
