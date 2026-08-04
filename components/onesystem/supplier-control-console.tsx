"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine,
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
import {
  type EditableErpRecord,
  getSupabaseSession,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";
import type { Supplier, SupplierCategory } from "@/lib/db/types";

type SupplierRow = {
  id: string;
  remoteId?: string;
  name: string;
  category: string;
  contactName: string;
  phone: string;
  email: string;
  active: boolean;
  createdAt: string;
};

type SupplierDraft = Omit<SupplierRow, "createdAt">;

type SupplierCategoryRow = {
  id: string;
  remoteId?: string;
  name: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

const SUPPLIER_ROUTE = "/supplier";
const SUPPLIER_STORAGE_KEY = "atlas-maison-suppliers";
const SUPPLIER_CATEGORY_STORAGE_KEY = "atlas-maison-supplier-categories";
const SUPPLIER_SOURCE_TABLES = ["supplier_categories", "suppliers", "expenses", "supplier_bills", "inventory_items", "inventory_movements"];

const seedSupplierCategories: SupplierCategoryRow[] = ["Ingredients", "Packaging", "Delivery", "Utilities", "Staff Cost", "Misc"].map((name) => ({
  id: `supplier-category-${name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}`,
  name,
  active: true,
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z"
}));

const seedSuppliers: SupplierRow[] = [
  { id: "supplier-premium-dairy", name: "Premium Dairy", category: "Ingredients", contactName: "", phone: "", email: "", active: true, createdAt: "2026-06-01T00:00:00.000Z" },
  { id: "supplier-box-studio", name: "Box Studio", category: "Packaging", contactName: "", phone: "", email: "", active: true, createdAt: "2026-06-01T00:00:00.000Z" },
  { id: "supplier-lalamove", name: "Lalamove", category: "Delivery", contactName: "", phone: "", email: "", active: true, createdAt: "2026-06-01T00:00:00.000Z" },
  { id: "supplier-mills-my", name: "Mills MY", category: "Ingredients", contactName: "", phone: "", email: "", active: true, createdAt: "2026-06-01T00:00:00.000Z" },
  { id: "supplier-packpro", name: "PackPro", category: "Packaging", contactName: "", phone: "", email: "", active: true, createdAt: "2026-06-01T00:00:00.000Z" }
];

const emptyDraft: SupplierDraft = {
  id: "",
  name: "",
  category: "Ingredients",
  contactName: "",
  phone: "",
  email: "",
  active: true
};

function makeSupplierId(name: string) {
  const slug = name.toLowerCase().trim().replaceAll(/[^a-z0-9]+/g, "-").replaceAll(/(^-|-$)/g, "");
  return `supplier-${slug || Date.now().toString(36)}`;
}

function makeSupplierCategoryId(name: string) {
  const slug = name.toLowerCase().trim().replaceAll(/[^a-z0-9]+/g, "-").replaceAll(/(^-|-$)/g, "");
  return `supplier-category-${slug || Date.now().toString(36)}`;
}

function loadLocalSuppliers() {
  if (typeof window === "undefined") return seedSuppliers;

  const raw = window.localStorage.getItem(SUPPLIER_STORAGE_KEY);
  if (!raw) return seedSuppliers;

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as SupplierRow[] : seedSuppliers;
  } catch {
    return seedSuppliers;
  }
}

function saveLocalSuppliers(rows: SupplierRow[]) {
  window.localStorage.setItem(SUPPLIER_STORAGE_KEY, JSON.stringify(rows));
}

function loadLocalSupplierCategories() {
  if (typeof window === "undefined") return seedSupplierCategories;

  const raw = window.localStorage.getItem(SUPPLIER_CATEGORY_STORAGE_KEY);
  if (!raw) return seedSupplierCategories;

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as SupplierCategoryRow[] : seedSupplierCategories;
  } catch {
    return seedSupplierCategories;
  }
}

function saveLocalSupplierCategories(rows: SupplierCategoryRow[]) {
  window.localStorage.setItem(SUPPLIER_CATEGORY_STORAGE_KEY, JSON.stringify(rows));
}

function supplierFromRemote(row: Supplier): SupplierRow {
  return {
    id: row.id,
    remoteId: row.id,
    name: row.name,
    category: row.category ?? "",
    contactName: row.contact_name ?? "",
    phone: row.phone ?? "",
    email: row.email ?? "",
    active: row.active,
    createdAt: row.created_at
  };
}

function supplierCategoryFromRemote(row: SupplierCategory): SupplierCategoryRow {
  return {
    id: row.id,
    remoteId: row.id,
    name: row.name,
    active: row.active,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function draftToSupplier(draft: SupplierDraft): SupplierRow {
  return {
    ...draft,
    id: draft.id || makeSupplierId(draft.name),
    name: draft.name.trim(),
    category: draft.category.trim(),
    contactName: draft.contactName.trim(),
    phone: draft.phone.trim(),
    email: draft.email.trim(),
    createdAt: new Date().toISOString()
  };
}

function supplierToDraft(row: SupplierRow): SupplierDraft {
  return {
    id: row.id,
    remoteId: row.remoteId,
    name: row.name,
    category: row.category,
    contactName: row.contactName,
    phone: row.phone,
    email: row.email,
    active: row.active
  };
}

function supplierSummaryRecord(rows: SupplierRow[]): EditableErpRecord {
  const activeCount = rows.filter((row) => row.active).length;

  return {
    id: "SUPPLIER-MASTER",
    title: "Supplier master",
    subtitle: `${rows.length} suppliers, ${activeCount} active`,
    status: "Active",
    owner: "Finance",
    nextAction: "Use supplier in expenses and purchases",
    editableBy: "Manager / Finance",
    lockState: "Referenced by expenses",
    amount: `${activeCount} active`,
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

export function SupplierControlConsole() {
  const [rows, setRows] = useState<SupplierRow[]>(() => loadLocalSuppliers());
  const [categoryRows, setCategoryRows] = useState<SupplierCategoryRow[]>(() => loadLocalSupplierCategories());
  const [draft, setDraft] = useState<SupplierDraft>(emptyDraft);
  const [formOpen, setFormOpen] = useState(false);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState("");
  const [editingCategoryName, setEditingCategoryName] = useState("");
  const [query, setQuery] = useState("");
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase supplier sync ready" : "Local supplier master active");

  useEffect(() => {
    const localRows = loadLocalSuppliers();
    const localCategoryRows = loadLocalSupplierCategories();
    setRows(localRows);
    setCategoryRows(localCategoryRows);
    saveLocalErpRecords(SUPPLIER_ROUTE, [supplierSummaryRecord(localRows)]);

    async function loadRemoteSuppliers() {
      const supabase = createBrowserSupabaseClient();
      const session = supabase ? await getSupabaseSession(supabase) : null;

      if (!supabase || !session) return;

      const [supplierResult, categoryResult] = await Promise.all([
        supabase.from("suppliers").select("*").order("name"),
        supabase.from("supplier_categories").select("*").order("name")
      ]);

      if (supplierResult.error) {
        setSyncStatus(`Suppliers not loaded. ${supplierResult.error.message}`);
        return;
      }

      if (!categoryResult.error && categoryResult.data?.length) {
        const remoteCategoryRows = categoryResult.data.map(supplierCategoryFromRemote);
        setCategoryRows(remoteCategoryRows);
        saveLocalSupplierCategories(remoteCategoryRows);
      }

      if (supplierResult.data?.length) {
        const remoteRows = supplierResult.data.map(supplierFromRemote);
        setRows(remoteRows);
        saveLocalSuppliers(remoteRows);
        saveLocalErpRecords(SUPPLIER_ROUTE, [supplierSummaryRecord(remoteRows)]);
        setSyncStatus(categoryResult.error ? `Suppliers loaded. Categories not loaded: ${categoryResult.error.message}` : "Suppliers and categories loaded from Supabase");
        return;
      }

      setSyncStatus(categoryResult.error ? `Supabase ready. Categories not loaded: ${categoryResult.error.message}` : "Supabase ready. First supplier save will sync.");
    }

    void loadRemoteSuppliers();
  }, []);

  const categories = useMemo(() => categoryRows.filter((row) => row.active).sort((a, b) => a.name.localeCompare(b.name)), [categoryRows]);
  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;

    return rows.filter((row) => [row.name, row.category, row.contactName, row.phone, row.email].join(" ").toLowerCase().includes(needle));
  }, [query, rows]);

  function persist(nextRows: SupplierRow[], status: string) {
    setRows(nextRows);
    saveLocalSuppliers(nextRows);
    saveLocalErpRecords(SUPPLIER_ROUTE, [supplierSummaryRecord(nextRows)]);
    setSyncStatus(status);
  }

  function persistCategoryOptions(nextRows: SupplierCategoryRow[], status: string) {
    setCategoryRows(nextRows);
    saveLocalSupplierCategories(nextRows);
    setSyncStatus(status);
  }

  function categoryNameTaken(name: string, exceptId = "") {
    const normalizedName = name.trim().toLowerCase();
    return categoryRows.some((row) => row.id !== exceptId && row.name.toLowerCase() === normalizedName);
  }

  async function addCategoryOption() {
    const name = newCategoryName.trim();

    if (!name) {
      setSyncStatus("Category not added. Enter a category name.");
      return;
    }

    if (categoryNameTaken(name)) {
      setSyncStatus("Category not added. That option already exists.");
      return;
    }

    const now = new Date().toISOString();
    let category: SupplierCategoryRow = {
      id: makeSupplierCategoryId(name),
      name,
      active: true,
      createdAt: now,
      updatedAt: now
    };
    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (supabase && session) {
      const { data, error } = await supabase
        .from("supplier_categories")
        .insert({ name, active: true })
        .select()
        .single();

      if (error || !data) {
        setSyncStatus(`Category not added. ${error?.message ?? "No category returned from Supabase."}`);
        return;
      }

      category = supplierCategoryFromRemote(data);
    }

    persistCategoryOptions([...categoryRows, category], supabase && session ? "Category added to Supabase" : "Category added locally. Sign in for Supabase sync.");
    setDraft((current) => ({ ...current, category: name }));
    setNewCategoryName("");
  }

  async function renameCategoryOption(category: SupplierCategoryRow) {
    const name = editingCategoryName.trim();

    if (!name) {
      setSyncStatus("Category not renamed. Enter a category name.");
      return;
    }

    if (categoryNameTaken(name, category.id)) {
      setSyncStatus("Category not renamed. That option already exists.");
      return;
    }

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;
    let savedCategory = { ...category, name, updatedAt: new Date().toISOString() };

    if (supabase && session) {
      const remoteId = category.remoteId || category.id;
      const { data, error } = await supabase
        .from("supplier_categories")
        .update({ name, updated_at: savedCategory.updatedAt })
        .eq("id", remoteId)
        .select()
        .single();

      if (error || !data) {
        setSyncStatus(`Category not renamed. ${error?.message ?? "No category returned from Supabase."}`);
        return;
      }

      savedCategory = supplierCategoryFromRemote(data);
    }

    const nextRows = rows.map((row) => row.category === category.name ? { ...row, category: name } : row);
    setRows(nextRows);
    saveLocalSuppliers(nextRows);
    saveLocalErpRecords(SUPPLIER_ROUTE, [supplierSummaryRecord(nextRows)]);
    persistCategoryOptions(
      categoryRows.map((row) => row.id === category.id ? savedCategory : row),
      supabase && session ? "Category renamed in Supabase" : "Category renamed locally. Sign in for Supabase sync."
    );
    setDraft((current) => current.category === category.name ? { ...current, category: name } : current);
    setEditingCategoryId("");
    setEditingCategoryName("");
  }

  async function deleteCategoryOption(category: SupplierCategoryRow) {
    const supplierCount = rows.filter((row) => row.category === category.name).length;

    if (supplierCount > 0) {
      setSyncStatus(`Category not deleted. It is used by ${supplierCount} supplier${supplierCount === 1 ? "" : "s"}.`);
      return;
    }

    if (!(await confirmDestructiveAction({ itemName: `supplier category ${category.name}` }))) return;

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (supabase && session) {
      const remoteId = category.remoteId || category.id;
      const { error } = await supabase.from("supplier_categories").delete().eq("id", remoteId);

      if (error) {
        setSyncStatus(`Category not deleted. ${error.message}`);
        return;
      }
    }

    const nextCategories = categoryRows.filter((row) => row.id !== category.id);
    persistCategoryOptions(nextCategories, supabase && session ? "Category deleted from Supabase" : "Category deleted locally. Sign in for Supabase sync.");
    setDraft((current) => current.category === category.name ? { ...current, category: nextCategories[0]?.name ?? "" } : current);
  }

  function openCreateSupplier() {
    setDraft({ ...emptyDraft, category: categories[0]?.name ?? "" });
    setCategoryManagerOpen(false);
    setFormOpen(true);
  }

  function openEditSupplier(row: SupplierRow) {
    setDraft(supplierToDraft(row));
    setCategoryManagerOpen(false);
    setFormOpen(true);
  }

  async function syncSupplier(row: SupplierRow) {
    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session) {
      return { row, status: "Supplier saved locally. Sign in for Supabase sync." };
    }

    const payload = {
      name: row.name,
      category: row.category || null,
      contact_name: row.contactName || null,
      phone: row.phone || null,
      email: row.email || null,
      active: row.active
    };
    const result = row.remoteId
      ? await supabase.from("suppliers").update(payload).eq("id", row.remoteId).select().single()
      : await supabase.from("suppliers").upsert(payload, { onConflict: "name" }).select().single();

    if (result.error || !result.data) {
      return { row, status: `Supplier saved locally. Supabase suppliers write failed: ${result.error?.message ?? "No supplier returned."}` };
    }

    const savedRow = { ...row, id: row.id || result.data.id, remoteId: result.data.id };
    const record = supplierSummaryRecord(rows);
    const erpResult = await upsertSupabaseErpRecord(supabase, SUPPLIER_ROUTE, record, SUPPLIER_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, SUPPLIER_ROUTE, "supplier_saved", record, SUPPLIER_SOURCE_TABLES);
    }

    return {
      row: savedRow,
      status: erpResult.ok ? "Supplier saved to Supabase" : `Supplier saved. Route summary pending: ${erpResult.status}`
    };
  }

  async function saveSupplier() {
    const supplier = draftToSupplier(draft);

    if (!supplier.name) {
      setSyncStatus("Supplier not saved. Name is required.");
      return;
    }

    const result = await syncSupplier(supplier);
    const nextRows = draft.id
      ? rows.map((row) => (row.id === draft.id ? result.row : row))
      : [result.row, ...rows.filter((row) => row.name !== result.row.name)];

    persist(nextRows, result.status);
    setDraft(emptyDraft);
    setFormOpen(false);
  }

  async function deleteSupplier(row: SupplierRow) {
    if (!(await confirmDestructiveAction({ itemName: `supplier ${row.name}` }))) return;

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (supabase && session && row.remoteId) {
      const { error } = await supabase.from("suppliers").delete().eq("id", row.remoteId);

      if (error) {
        setSyncStatus(`Supplier not deleted. It may be referenced by expenses or purchases: ${error.message}`);
        return;
      }

      await logSupabaseErpRecordAction(supabase, SUPPLIER_ROUTE, "supplier_deleted", supplierSummaryRecord(rows), SUPPLIER_SOURCE_TABLES);
    }

    persist(rows.filter((item) => item.id !== row.id), "Supplier removed.");
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="supplier-control-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>Supplier Management</CardTitle>
            <CardDescription>Maintain suppliers used by expenses, supplier bills, inventory and purchase requests.</CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 md:grid-cols-3">
          <MetricCard detail="Supplier master records" label="Suppliers" value={`${rows.length}`} />
          <MetricCard detail="Available for expense entry" label="Active" value={`${rows.filter((row) => row.active).length}`} />
          <MetricCard detail="Supplier categories" label="Categories" value={`${categories.length}`} />
        </section>

        <FormDialog
          badge={draft.id ? "Edit supplier" : "Create supplier"}
          closeLabel="Close supplier form"
          description="Create or update a supplier master record."
          onClose={() => setFormOpen(false)}
          open={formOpen}
          title={draft.id ? "Edit supplier" : "Create supplier"}
        >
          <section className="grid gap-3 rounded-2xl border bg-muted/20 p-4 md:grid-cols-2">
            <Input aria-label="Supplier name" onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Supplier name" value={draft.name} />
            <div className="grid gap-2">
              <NativeSelect label="Supplier category" onChange={(value) => setDraft({ ...draft, category: value })} value={draft.category}>
                <option disabled value="">Select category</option>
                {categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}
              </NativeSelect>
              <Button
                aria-expanded={categoryManagerOpen}
                className="w-fit px-2 text-xs"
                onClick={() => setCategoryManagerOpen((current) => !current)}
                size="sm"
                type="button"
                variant="ghost"
              >
                <RiEditLine className="size-4" />
                Manage category options
              </Button>
            </div>
            {categoryManagerOpen ? (
              <div className="grid gap-3 rounded-2xl border bg-background p-3 md:col-span-2" data-testid="supplier-category-manager">
                <div>
                  <h3 className="text-sm font-semibold">Category options</h3>
                  <p className="text-xs text-muted-foreground">Add a new option or rename an existing category. Categories already used by suppliers cannot be deleted.</p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    aria-label="New supplier category"
                    onChange={(event) => setNewCategoryName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void addCategoryOption();
                      }
                    }}
                    placeholder="New category name"
                    value={newCategoryName}
                  />
                  <Button className="shrink-0" onClick={() => void addCategoryOption()} size="sm" type="button">
                    <RiAddLine className="size-4" />
                    Add option
                  </Button>
                </div>
                <div className="grid max-h-64 gap-2 overflow-y-auto pr-1">
                  {categories.map((category) => (
                    <div className="flex min-h-9 items-center gap-2 rounded-xl border bg-muted/20 px-2 py-1.5" key={category.id}>
                      {editingCategoryId === category.id ? (
                        <>
                          <Input
                            aria-label={`Rename ${category.name}`}
                            className="h-8"
                            onChange={(event) => setEditingCategoryName(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                void renameCategoryOption(category);
                              }
                            }}
                            value={editingCategoryName}
                          />
                          <Button onClick={() => void renameCategoryOption(category)} size="sm" type="button">Save</Button>
                          <Button onClick={() => setEditingCategoryId("")} size="sm" type="button" variant="ghost">Cancel</Button>
                        </>
                      ) : (
                        <>
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">{category.name}</span>
                          <Button
                            aria-label={`Edit category ${category.name}`}
                            onClick={() => {
                              setEditingCategoryId(category.id);
                              setEditingCategoryName(category.name);
                            }}
                            size="icon-sm"
                            type="button"
                            variant="ghost"
                          >
                            <RiEditLine className="size-4" />
                          </Button>
                          <Button
                            aria-label={`Delete category ${category.name}`}
                            className="text-destructive"
                            onClick={() => void deleteCategoryOption(category)}
                            size="icon-sm"
                            type="button"
                            variant="ghost"
                          >
                            <RiDeleteBinLine className="size-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            <Input aria-label="Supplier contact name" onChange={(event) => setDraft({ ...draft, contactName: event.target.value })} placeholder="Contact name" value={draft.contactName} />
            <Input aria-label="Supplier phone" onChange={(event) => setDraft({ ...draft, phone: event.target.value })} placeholder="Phone" value={draft.phone} />
            <Input aria-label="Supplier email" onChange={(event) => setDraft({ ...draft, email: event.target.value })} placeholder="Email" value={draft.email} />
            <NativeSelect label="Supplier status" onChange={(value) => setDraft({ ...draft, active: value === "active" })} value={draft.active ? "active" : "inactive"}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </NativeSelect>
            <div className="flex gap-2 md:col-span-2">
              <Button className="gap-2" onClick={() => void saveSupplier()} type="button">
                {draft.id ? <RiSave3Line className="size-4" /> : <RiAddLine className="size-4" />}
                {draft.id ? "Save supplier" : "Create supplier"}
              </Button>
              <Button onClick={() => setFormOpen(false)} type="button" variant="outline">Cancel</Button>
            </div>
          </section>
        </FormDialog>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="font-semibold">Supplier list</h3>
            <p className="text-sm text-muted-foreground">Use this master list before selecting suppliers in expenses and purchase flows.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="gap-2" onClick={openCreateSupplier} type="button"><RiAddLine className="size-4" /> Add supplier</Button>
            <Input aria-label="Search suppliers" className="h-9 sm:w-72" onChange={(event) => setQuery(event.target.value)} placeholder="Search suppliers" value={query} />
          </div>
        </div>

        <div className="grid gap-3 md:hidden">
          {filteredRows.map((row) => (
            <div className="rounded-2xl border bg-background p-4" key={`mobile-${row.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{row.name}</div>
                  <p className="text-xs text-muted-foreground">{row.category || "No category"} - {row.phone || row.email || "No contact"}</p>
                </div>
                <Badge variant="secondary">{row.active ? "Active" : "Inactive"}</Badge>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => openEditSupplier(row)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                <Button className="text-destructive" onClick={() => void deleteSupplier(row)} size="sm" type="button" variant="outline"><RiDeleteBinLine className="size-4" /> Delete</Button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden rounded-2xl border bg-background md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Supplier</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <span className="font-medium">{row.name}</span>
                    <p className="text-xs text-muted-foreground">{row.email || "No email"}</p>
                  </TableCell>
                  <TableCell>{row.category || "No category"}</TableCell>
                  <TableCell>
                    <span>{row.contactName || "No contact"}</span>
                    <p className="text-xs text-muted-foreground">{row.phone || "No phone"}</p>
                  </TableCell>
                  <TableCell><Badge variant="secondary">{row.active ? "Active" : "Inactive"}</Badge></TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button onClick={() => openEditSupplier(row)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                      <Button className="text-destructive" onClick={() => void deleteSupplier(row)} size="sm" type="button" variant="outline"><RiDeleteBinLine className="size-4" /> Delete</Button>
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
