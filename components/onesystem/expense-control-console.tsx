"use client";

import Link from "next/link";
import { RiAddLine, RiCheckboxCircleLine, RiDeleteBinLine, RiEditLine, RiExternalLinkLine, RiFileTextLine, RiImageLine, RiMore2Fill, RiSave3Line, RiUploadCloud2Line } from "@remixicon/react";
import { useEffect, useMemo, useState } from "react";

import { MetricCard } from "@/components/onesystem/app-shell";
import { FormDialog } from "@/components/onesystem/form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
  allocationsFromMode,
  allocationLabel,
  defaultCompanyAllocations,
  percentForCompany,
  splitModeFromAllocations,
  validateCompanyAllocations,
  type CompanyAllocation as CompanyAllocationDraft,
  type CompanySplitMode
} from "@/lib/onesystem/company-allocation";
import {
  deleteSupabaseErpRecord,
  type EditableErpRecord,
  getSupabaseSession,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import { loadPhase1Records, savePhase1Records } from "@/lib/phase1/browser-store";
import { buildExpenseReceiptStoragePath, calculateExpenseSummary, seedPhase1Records, type ExpenseRecord, type Phase1Records } from "@/lib/phase1/finance-ledger";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv, type BrowserSupabaseClient } from "@/lib/supabase/browser";
import type { Attachment, Company, CompanyAllocation, Expense, Supplier } from "@/lib/db/types";

type ExpenseForm = {
  id: string;
  remoteId?: string;
  date: string;
  category: string;
  supplier: string;
  amount: string;
  receiptStatus: "Attached" | "Missing";
  receiptFileName?: string;
  receiptStoragePath?: string;
  receiptUrl?: string;
  receiptUploadedAt?: string;
  approved: boolean;
  paid: boolean;
  paidAt?: string;
  companySplitMode: CompanySplitMode;
  bakeryPercent: string;
  cafePercent: string;
  notes: string;
};

type ExpenseDeleteResult =
  | { ok: true; status: string }
  | { ok: false; status: string };

type SupplierOption = {
  id: string;
  name: string;
  category: string;
  phone: string;
  email: string;
  active: boolean;
};

const expenseReceiptBucket = "expense-receipts";
const EXPENSE_ROUTE = "/finance/expenses";
const EXPENSE_SOURCE_TABLES = ["expenses", "company_allocations", "companies", "suppliers", "attachments", "approvals", "finance_corrections"];
const EXPENSE_SOURCE_SYSTEM = "finance_expenses_console";

const emptyExpense: ExpenseForm = {
  id: "",
  date: "2026-06-14",
  category: "Ingredients",
  supplier: "",
  amount: "0.00",
  receiptStatus: "Missing",
  approved: true,
  paid: false,
  companySplitMode: "bakery",
  bakeryPercent: "100",
  cafePercent: "0",
  notes: ""
};

const expenseCategories = ["Ingredients", "Packaging", "Utilities", "Staff Cost", "Delivery", "Misc"];
const expenseCategoryToDb: Record<string, string> = {
  Ingredients: "ingredients",
  Packaging: "packaging",
  Utilities: "utilities",
  "Staff Cost": "staff",
  Delivery: "delivery",
  Misc: "misc"
};
const expenseCategoryFromDb: Record<string, string> = Object.fromEntries(
  Object.entries(expenseCategoryToDb).map(([label, value]) => [value, label])
);

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function remoteExpenseId(expense: ExpenseRecord) {
  return expense.remoteId || (isUuid(expense.id) ? expense.id : undefined);
}

function receiptObjectPath(expense: Pick<ExpenseRecord, "receiptStoragePath">) {
  return expense.receiptStoragePath?.startsWith(`${expenseReceiptBucket}/`)
    ? expense.receiptStoragePath.slice(expenseReceiptBucket.length + 1)
    : undefined;
}

function canViewReceipt(expense: Pick<ExpenseRecord, "receiptStoragePath" | "receiptUrl">) {
  return Boolean(receiptObjectPath(expense) || expense.receiptUrl);
}

function receiptDisplayName(expense: Pick<ExpenseRecord, "receiptFileName" | "receiptStoragePath" | "receiptUrl">) {
  const reference = expense.receiptFileName || expense.receiptStoragePath || expense.receiptUrl || "Receipt";
  const withoutQuery = reference.split(/[?#]/)[0];
  const finalSegment = withoutQuery.split("/").pop();

  if (!finalSegment) return "Receipt";

  try {
    return decodeURIComponent(finalSegment);
  } catch {
    return finalSegment;
  }
}

function receiptPreviewKind(expense: Pick<ExpenseRecord, "receiptFileName" | "receiptStoragePath" | "receiptUrl">) {
  const reference = [expense.receiptFileName, expense.receiptStoragePath, expense.receiptUrl]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (reference.includes("data:application/pdf") || /\.pdf(?:[?#\s]|$)/.test(reference)) return "pdf";
  if (reference.includes("data:image/") || /\.(?:avif|gif|heic|heif|jpe?g|png|webp)(?:[?#\s]|$)/.test(reference)) return "image";
  return "file";
}

function ReceiptPreview({
  expense,
  previewUrl,
  onOpen,
  actionLabel = "Open receipt",
  compact = false
}: {
  expense: Pick<ExpenseRecord, "id" | "receiptFileName" | "receiptStoragePath" | "receiptUrl">;
  previewUrl?: string;
  onOpen: () => void;
  actionLabel?: string;
  compact?: boolean;
}) {
  const fileName = receiptDisplayName(expense);
  const kind = receiptPreviewKind(expense);
  const [mediaFailed, setMediaFailed] = useState(false);

  useEffect(() => {
    setMediaFailed(false);
  }, [previewUrl]);

  if (!previewUrl && !canViewReceipt(expense)) {
    return <span className="text-sm text-muted-foreground">No receipt</span>;
  }

  return (
    <div className={compact ? "flex min-w-0 flex-1 items-center gap-2" : "flex min-w-36 items-center gap-2.5"} data-testid="expense-receipt-thumbnail">
      <div className={`relative shrink-0 overflow-hidden rounded-lg border bg-muted/40 shadow-sm ${compact ? "h-14 w-11" : "h-16 w-12"}`}>
        {previewUrl && kind === "image" && !mediaFailed ? (
          // Receipt URLs can be short-lived Supabase links, so a native image is used instead of a configured remote image host.
          // eslint-disable-next-line @next/next/no-img-element
          <img alt={`Preview of ${fileName}`} className="h-full w-full bg-white object-contain" loading="lazy" onError={() => setMediaFailed(true)} src={previewUrl} />
        ) : null}
        {previewUrl && kind === "pdf" && !mediaFailed ? (
          <iframe
            aria-label={`First page preview of ${fileName}`}
            className="pointer-events-none h-full w-full bg-white"
            loading="lazy"
            onError={() => setMediaFailed(true)}
            src={`${previewUrl}#page=1&toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
            title={`First page preview of ${fileName}`}
          />
        ) : null}
        {!previewUrl || kind === "file" || mediaFailed ? (
          <div className="grid h-full place-items-center text-muted-foreground">
            {kind === "image" ? <RiImageLine aria-hidden="true" className="size-5" /> : <RiFileTextLine aria-hidden="true" className="size-5" />}
          </div>
        ) : null}
        <button
          aria-label={`${actionLabel} ${fileName}`}
          className="absolute inset-0 rounded-lg outline-none ring-primary/50 transition hover:bg-foreground/5 focus-visible:ring-2"
          onClick={onOpen}
          type="button"
        >
          <span className="sr-only">{actionLabel} {fileName}</span>
        </button>
      </div>
      <div className="min-w-0">
        <div className="max-w-28 truncate text-xs font-medium" title={fileName}>{fileName}</div>
        <Button className="h-auto p-0 text-xs" onClick={onOpen} size="sm" variant="link">
          <RiExternalLinkLine data-icon="inline-start" />
          {actionLabel}
        </Button>
      </div>
    </div>
  );
}

function isMissingAttachmentCompatibilityColumn(error: { message?: string } | null | undefined) {
  return Boolean(error?.message && (
    error.message.includes("owner_record_key") ||
    error.message.includes("public_url") ||
    error.message.includes("status")
  ));
}

function isMissingCompanyDimensionError(error: { message?: string } | null | undefined) {
  return Boolean(error?.message && (
    error.message.includes("Could not find the table 'atlas.companies'") ||
    error.message.includes("Could not find the table 'atlas.company_allocations'") ||
    error.message.includes("schema cache")
  ));
}

function companyDimensionMissingMessage(detail?: string) {
  return [
    "Expense not saved. Company dimension is not deployed in Supabase.",
    "Apply supabase/schema.sql so atlas.companies and atlas.company_allocations exist and are exposed to the API.",
    detail ? `Supabase detail: ${detail}` : ""
  ].filter(Boolean).join(" ");
}

function companyDimensionPendingWarning(detail?: string) {
  return [
    "Expense saved to Supabase. Company split sync is pending until the company dimension schema is deployed.",
    "Apply supabase/schema.sql so atlas.companies and atlas.company_allocations exist and are exposed to the API.",
    detail ? `Supabase detail: ${detail}` : ""
  ].filter(Boolean).join(" ");
}

function expenseMonthKey(date: string) {
  return /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : "undated";
}

function monthTabLabel(month: string) {
  if (month === "all") return "All";
  if (month === "undated") return "No date";

  const parsed = new Date(`${month}-01T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? month
    : new Intl.DateTimeFormat("en-MY", { month: "short", year: "numeric" }).format(parsed);
}

function money(value: number) {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    maximumFractionDigits: 0
  }).format(value);
}

function moneyWithCents(value: number) {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function expenseDateLabel(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function numberValue(value: string) {
  const parsed = Number(value.replace(/,/g, "").replace(/^RM\s*/i, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatMoneyInput(value: string | number) {
  const normalized = String(value).replace(/,/g, "").replace(/^RM\s*/i, "");
  const parsed = Number(normalized);

  if (!Number.isFinite(parsed)) {
    return "0.00";
  }

  return new Intl.NumberFormat("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(parsed);
}

function normalizeMoneyDraft(value: string) {
  const cleaned = value.replace(/[^0-9.]/g, "");
  if (!cleaned) return "";

  const decimalIndex = cleaned.indexOf(".");
  const whole = (decimalIndex >= 0 ? cleaned.slice(0, decimalIndex) : cleaned) || "0";
  const parsedWhole = Number(whole);

  if (!Number.isFinite(parsedWhole)) return "";

  const formattedWhole = new Intl.NumberFormat("en-MY", { maximumFractionDigits: 0 }).format(parsedWhole);
  if (decimalIndex < 0) return formattedWhole;

  const decimal = cleaned.slice(decimalIndex + 1).replaceAll(".", "").slice(0, 2);
  return `${formattedWhole}.${decimal}`;
}

function nextExpenseId(rows: Array<{ id: string }>) {
  return `expense-${String(rows.length + 1).padStart(3, "0")}`;
}

function expenseToForm(row: ExpenseRecord): ExpenseForm {
  const companySplitMode = splitModeFromAllocations(row.companyAllocations ?? defaultCompanyAllocations);

  return {
    ...row,
    amount: formatMoneyInput(row.amount),
    companySplitMode,
    bakeryPercent: String(percentForCompany(row.companyAllocations ?? defaultCompanyAllocations, "bakery")),
    cafePercent: String(percentForCompany(row.companyAllocations ?? defaultCompanyAllocations, "cafe"))
  };
}

function formToExpense(form: ExpenseForm, records: Phase1Records): ExpenseRecord {
  const companyAllocations = allocationsFromMode(
    form.companySplitMode,
    numberValue(form.bakeryPercent),
    numberValue(form.cafePercent)
  );

  return {
    id: form.id || nextExpenseId(records.expenses),
    remoteId: form.remoteId,
    date: form.date,
    category: form.category,
    supplier: form.supplier,
    amount: numberValue(form.amount),
    receiptStatus: form.receiptStatus,
    receiptFileName: form.receiptFileName,
    receiptStoragePath: form.receiptStoragePath,
    receiptUrl: form.receiptUrl,
    receiptUploadedAt: form.receiptUploadedAt,
    approved: form.approved,
    paid: form.paid,
    paidAt: form.paid ? form.paidAt : undefined,
    companyAllocations,
    notes: form.notes
  };
}

function expenseFromRemote(
  row: Expense,
  suppliersById: Map<string, Supplier>,
  attachmentsByExpenseId: Map<string, Attachment>,
  allocationsByExpenseId: Map<string, CompanyAllocationDraft[]>
): ExpenseRecord {
  const attachment = attachmentsByExpenseId.get(row.id) ?? (row.source_row_id ? attachmentsByExpenseId.get(row.source_row_id) : undefined);
  const receiptStoragePath = attachment?.storage_path;
  const receiptUrl = row.receipt_url ?? attachment?.public_url ?? undefined;
  const receiptFileName = attachment?.file_name;

  return {
    id: row.source_row_id || row.id,
    remoteId: row.id,
    date: row.date,
    category: expenseCategoryFromDb[row.category] ?? row.category,
    supplier: row.supplier_id ? suppliersById.get(row.supplier_id)?.name ?? "" : "",
    amount: Number(row.amount ?? 0),
    receiptStatus: receiptUrl || receiptStoragePath ? "Attached" : "Missing",
    receiptFileName,
    receiptStoragePath,
    receiptUrl,
    receiptUploadedAt: attachment?.created_at ?? row.created_at,
    approved: row.status === "approved",
    paid: Boolean(row.paid_at),
    paidAt: row.paid_at ?? undefined,
    companyAllocations: allocationsByExpenseId.get(row.id) ?? defaultCompanyAllocations,
    notes: row.description ?? ""
  };
}

function expenseErpRecord(expense: ExpenseRecord): EditableErpRecord {
  return {
    id: expense.id,
    title: `${expense.date} - ${expense.category}`,
    subtitle: `${allocationLabel(expense.companyAllocations ?? defaultCompanyAllocations)} - ${expense.supplier || "No supplier"} - ${expense.notes || "No notes"}`,
    status: expense.approved ? "approved" : "draft",
    owner: expense.approved ? "Owner" : "Staff",
    nextAction: expense.approved ? "Move draft if incorrect" : "Approve expense",
    editableBy: expense.approved ? "Owner correction" : "Staff / Manager",
    lockState: expense.approved ? "Approved into P&L" : "Draft editable",
    amount: money(expense.amount),
    updatedAt: expense.receiptUploadedAt ?? new Date().toISOString(),
    source: "admin"
  };
}

function publishExpenseRows(expenses: ExpenseRecord[]) {
  const records = expenses
    .map(expenseErpRecord)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

  saveLocalErpRecords(EXPENSE_ROUTE, records);
  return records;
}

function Field({
  label,
  children
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      <span>{label}</span>
      {children}
    </label>
  );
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

function CheckField({
  label,
  checked,
  onChange
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-9 items-center gap-2 rounded-4xl border border-input bg-input/30 px-3 text-sm font-medium">
      <input checked={checked} onChange={(event) => onChange(event.target.checked)} type="checkbox" />
      <span>{label}</span>
    </label>
  );
}

function supplierOptionsFromExpenses(expenses: ExpenseRecord[]): SupplierOption[] {
  const seen = new Set<string>();

  return expenses
    .map((expense) => expense.supplier.trim())
    .filter(Boolean)
    .filter((supplier) => {
      const key = supplier.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((supplier) => ({
      id: `local-${supplier.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}`,
      name: supplier,
      category: "",
      phone: "",
      email: "",
      active: true
    }));
}

function SupplierPicker({
  suppliers,
  value,
  onSearch,
  onSelect
}: {
  suppliers: SupplierOption[];
  value: string;
  onSearch: (value: string) => void;
  onSelect: (supplier: SupplierOption) => void;
}) {
  const needle = value.trim().toLowerCase();
  const filteredSuppliers = suppliers
    .filter((supplier) => supplier.active)
    .filter((supplier) => {
      if (!needle) return true;

      return [supplier.name, supplier.category, supplier.phone, supplier.email]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    })
    .slice(0, 6);
  const selectedSupplier = suppliers.find((supplier) => supplier.name === value);

  return (
    <div className="grid gap-2">
      <Input
        aria-label="Search supplier"
        onChange={(event) => onSearch(event.target.value)}
        placeholder="Search supplier"
        value={value}
      />
      <div className="max-h-44 overflow-y-auto rounded-2xl border bg-background p-2">
        {filteredSuppliers.length ? filteredSuppliers.map((supplier) => {
          const active = selectedSupplier?.id === supplier.id;

          return (
            <button
              aria-label={`Select supplier ${supplier.name}`}
              className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-muted ${active ? "bg-primary/10 text-primary" : ""}`}
              key={supplier.id}
              onClick={() => onSelect(supplier)}
              type="button"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{supplier.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{supplier.category || "No category"} - {supplier.phone || supplier.email || "No contact"}</span>
              </span>
              {active ? <Badge variant="secondary">Selected</Badge> : null}
            </button>
          );
        }) : (
          <div className="grid gap-2 px-3 py-2 text-sm text-muted-foreground">
            <span>No suppliers match this search.</span>
            <Link className="font-medium text-primary hover:underline" href="/supplier">Create supplier</Link>
          </div>
        )}
      </div>
      <Button asChild className="w-fit" size="sm" variant="outline">
        <Link href="/supplier">
          <RiExternalLinkLine data-icon="inline-start" />
          Manage suppliers
        </Link>
      </Button>
    </div>
  );
}

export function ExpenseControlConsole() {
  const [records, setRecords] = useState<Phase1Records>(() => seedPhase1Records());
  const [supplierOptions, setSupplierOptions] = useState<SupplierOption[]>(() => supplierOptionsFromExpenses(seedPhase1Records().expenses));
  const [storageReady, setStorageReady] = useState(false);
  const [draft, setDraft] = useState<ExpenseForm>(emptyExpense);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [activeMonth, setActiveMonth] = useState("all");
  const [companyFilter, setCompanyFilter] = useState("all");
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [receiptFilter, setReceiptFilter] = useState("all");
  const [approvalFilter, setApprovalFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [expenseSearch, setExpenseSearch] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState("");
  const [receiptPreviewUrls, setReceiptPreviewUrls] = useState<Record<string, string>>({});
  const [receiptPreviewRefreshKey, setReceiptPreviewRefreshKey] = useState(0);
  const [receiptError, setReceiptError] = useState("");
  const [receiptViewStatus, setReceiptViewStatus] = useState("");
  const [expenseSyncStatus, setExpenseSyncStatus] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const monthTabs = useMemo(() => {
    const months = Array.from(new Set(records.expenses.map((expense) => expenseMonthKey(expense.date))))
      .sort((a, b) => b.localeCompare(a));

    return ["all", ...months];
  }, [records.expenses]);
  const companyOptions = useMemo(() => Array.from(new Set(
    records.expenses.map((expense) => allocationLabel(expense.companyAllocations ?? defaultCompanyAllocations))
  )).sort((a, b) => a.localeCompare(b)), [records.expenses]);
  const expenseSupplierOptions = useMemo(() => Array.from(new Set(
    records.expenses.map((expense) => expense.supplier || "No supplier")
  )).sort((a, b) => a.localeCompare(b)), [records.expenses]);
  const filteredExpenses = useMemo(() => {
    const needle = expenseSearch.trim().toLowerCase();

    return records.expenses.filter((expense) => {
      const company = allocationLabel(expense.companyAllocations ?? defaultCompanyAllocations);
      const supplier = expense.supplier || "No supplier";
      const hasReceipt = canViewReceipt(expense);

      if (activeMonth !== "all" && expenseMonthKey(expense.date) !== activeMonth) return false;
      if (companyFilter !== "all" && company !== companyFilter) return false;
      if (supplierFilter !== "all" && supplier !== supplierFilter) return false;
      if (receiptFilter === "attached" && !hasReceipt) return false;
      if (receiptFilter === "missing" && hasReceipt) return false;
      if (approvalFilter === "approved" && !expense.approved) return false;
      if (approvalFilter === "draft" && expense.approved) return false;
      if (paymentFilter === "paid" && !expense.paid) return false;
      if (paymentFilter === "unpaid" && expense.paid) return false;
      if (needle && ![
        expense.date,
        expense.category,
        company,
        supplier,
        expense.notes
      ].join(" ").toLowerCase().includes(needle)) return false;

      return true;
    });
  }, [activeMonth, approvalFilter, companyFilter, expenseSearch, paymentFilter, receiptFilter, records.expenses, supplierFilter]);
  const filteredExpenseSummary = useMemo(() => calculateExpenseSummary(filteredExpenses), [filteredExpenses]);

  useEffect(() => {
    const stored = loadPhase1Records();
    setRecords(stored);
    setSupplierOptions(supplierOptionsFromExpenses(stored.expenses));
    publishExpenseRows(stored.expenses);
    setStorageReady(true);
    void loadRemoteExpenses(stored);
  }, []);

  useEffect(() => {
    if (!storageReady) {
      return;
    }

    savePhase1Records(records);
    publishExpenseRows(records.expenses);
  }, [records, storageReady]);

  useEffect(() => {
    if (activeMonth !== "all" && !monthTabs.includes(activeMonth)) {
      setActiveMonth("all");
    }
  }, [activeMonth, monthTabs]);

  useEffect(() => {
    if (!receiptFile) {
      setReceiptPreviewUrl("");
      return;
    }

    const previewUrl = URL.createObjectURL(receiptFile);
    setReceiptPreviewUrl(previewUrl);

    return () => URL.revokeObjectURL(previewUrl);
  }, [receiptFile]);

  useEffect(() => {
    let active = true;
    const viewableExpenses = records.expenses.filter(canViewReceipt);
    const directUrls = Object.fromEntries(
      viewableExpenses
        .filter((expense) => Boolean(expense.receiptUrl))
        .map((expense) => [expense.id, expense.receiptUrl as string])
    );
    const privateExpenses = viewableExpenses
      .map((expense) => ({ expense, objectPath: receiptObjectPath(expense) }))
      .filter((entry): entry is { expense: ExpenseRecord; objectPath: string } => Boolean(entry.objectPath));

    setReceiptPreviewUrls(directUrls);

    if (!privateExpenses.length) {
      return () => {
        active = false;
      };
    }

    async function loadPrivateReceiptPreviews() {
      const supabase = createBrowserSupabaseClient();
      if (!supabase || !(await getSupabaseSession(supabase))) return;

      const expenseIdByPath = new Map(privateExpenses.map(({ expense, objectPath }) => [objectPath, expense.id]));
      const { data, error } = await supabase.storage
        .from(expenseReceiptBucket)
        .createSignedUrls(privateExpenses.map(({ objectPath }) => objectPath), 60 * 15);

      if (!active || error || !data) return;

      const signedUrls = data.flatMap((receipt) => {
        const expenseId = receipt.path ? expenseIdByPath.get(receipt.path) : undefined;

        return expenseId && receipt.signedUrl && !receipt.error
          ? [[expenseId, receipt.signedUrl] as const]
          : [];
      });

      setReceiptPreviewUrls({
        ...directUrls,
        ...Object.fromEntries(signedUrls)
      });
    }

    void loadPrivateReceiptPreviews();
    const refreshTimer = window.setTimeout(() => {
      setReceiptPreviewRefreshKey((current) => current + 1);
    }, 60 * 10 * 1000);

    return () => {
      active = false;
      window.clearTimeout(refreshTimer);
    };
  }, [receiptPreviewRefreshKey, records.expenses]);

  function updateRecords(updater: (current: Phase1Records) => Phase1Records) {
    setRecords((current) => updater(current));
  }

  async function loadRemoteExpenses(stored: Phase1Records) {
    if (!hasBrowserSupabaseEnv()) return;

    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    const session = await getSupabaseSession(supabase);
    if (!session) return;

    const [{ data: expenseRows, error: expenseError }, { data: supplierRows }, { data: attachmentRows }, { data: companyRows }, { data: allocationRows }] = await Promise.all([
      supabase.from("expenses").select("*").order("created_at", { ascending: false }),
      supabase.from("suppliers").select("*"),
      supabase.from("attachments").select("*").eq("owner_table", "expenses"),
      supabase.from("companies").select("*"),
      supabase.from("company_allocations").select("*").eq("owner_table", "expenses")
    ]);

    if (supplierRows?.length) {
      setSupplierOptions(supplierRows.map((supplier: Supplier) => ({
        id: supplier.id,
        name: supplier.name,
        category: supplier.category ?? "",
        phone: supplier.phone ?? "",
        email: supplier.email ?? "",
        active: supplier.active
      })));
    }

    if (expenseError) {
      setExpenseSyncStatus(`Live Supabase expenses not loaded: ${expenseError.message}`);
      return;
    }

    const suppliersById = new Map((supplierRows ?? []).map((supplier) => [supplier.id, supplier]));
    const attachmentsByExpenseId = new Map<string, Attachment>();
    const companyKeyById = new Map((companyRows ?? []).map((company: Company) => [company.id, company.company_key]));
    const allocationsByExpenseId = new Map<string, CompanyAllocationDraft[]>();

    for (const attachment of attachmentRows ?? []) {
      if (attachment.owner_id) attachmentsByExpenseId.set(attachment.owner_id, attachment);
      if (attachment.owner_record_key) attachmentsByExpenseId.set(attachment.owner_record_key, attachment);
    }

    for (const allocation of allocationRows ?? []) {
      const companyKey = companyKeyById.get(allocation.company_id);
      if (companyKey !== "bakery" && companyKey !== "cafe") continue;
      const current = allocationsByExpenseId.get(allocation.owner_id) ?? [];
      allocationsByExpenseId.set(allocation.owner_id, [
        ...current,
        { companyKey, allocationPercent: Number(allocation.allocation_percent ?? 0) }
      ]);
    }

    const remoteExpenses = expenseRows.map((row) => expenseFromRemote(row, suppliersById, attachmentsByExpenseId, allocationsByExpenseId));
    const remoteRecords = { ...stored, expenses: remoteExpenses };

    setRecords(remoteRecords);
    publishExpenseRows(remoteExpenses);
    setExpenseSyncStatus("");
  }

  async function syncExpenseRecord(action: string, expense: ExpenseRecord): Promise<{ expense: ExpenseRecord; error: string | null; warning?: string | null }> {
    if (!hasBrowserSupabaseEnv()) return { expense, error: "Expense not saved. Supabase environment is required." };

    const supabase = createBrowserSupabaseClient();
    if (!supabase) return { expense, error: "Expense not saved. Supabase browser client is not configured." };

    const session = await getSupabaseSession(supabase);
    if (!session) return { expense, error: "Expense not saved. Sign in for Supabase sync." };

    const companyResult = await loadCompanyDimension(supabase);
    if (companyResult.error && !companyResult.missing) {
      return { expense, error: companyResult.error };
    }
    const companyWarning = companyResult.missing ? companyDimensionPendingWarning(companyResult.detail) : null;

    const supplierResult = await upsertRemoteSupplier(supabase, expense);

    if (supplierResult.error) {
      return { expense, error: supplierResult.error };
    }

    const remoteId = remoteExpenseId(expense);
    const paidAt = expense.paid ? expense.paidAt ?? new Date().toISOString() : null;
    const payload: Partial<Expense> = {
      date: expense.date,
      category: expenseCategoryToDb[expense.category] ?? expense.category.toLowerCase(),
      amount: expense.amount,
      supplier_id: supplierResult.supplierId,
      description: expense.notes,
      receipt_url: expense.receiptUrl ?? null,
      source_system: EXPENSE_SOURCE_SYSTEM,
      source_row_id: expense.id,
      status: expense.approved ? "approved" : "draft",
      entered_by: session.user.id,
      approved_by: expense.approved ? session.user.id : null,
      approved_at: expense.approved ? new Date().toISOString() : null,
      paid_at: paidAt
    };

    const response = remoteId
      ? await supabase.from("expenses").update(payload).eq("id", remoteId).select().single()
      : await supabase.from("expenses").insert(payload).select().single();

    if (response.error || !response.data) {
      return { expense, error: response.error?.message ?? "Supabase expense write failed." };
    }

    const savedExpense = {
      ...expense,
      remoteId: response.data.id,
      paidAt: paidAt ?? undefined
    };

    if (!companyResult.missing) {
      const allocationError = await syncCompanyAllocationRows(supabase, "expenses", response.data.id, savedExpense.companyAllocations, companyResult.companyByKey);
      if (allocationError) {
        return { expense: savedExpense, error: allocationError };
      }
    }

    const attachmentError = await syncReceiptAttachment(supabase, savedExpense, session.user.id);
    if (attachmentError) {
      return { expense: savedExpense, error: attachmentError };
    }

    const record = expenseErpRecord(savedExpense);
    const result = await upsertSupabaseErpRecord(supabase, EXPENSE_ROUTE, record, EXPENSE_SOURCE_TABLES);

    if (result.ok) {
      await logSupabaseErpRecordAction(supabase, EXPENSE_ROUTE, action, record, EXPENSE_SOURCE_TABLES);
    }

    return { expense: savedExpense, error: result.ok ? null : result.status, warning: companyWarning };
  }

  async function loadCompanyDimension(supabase: BrowserSupabaseClient): Promise<{ companyByKey: Map<string, string>; error: string | null; missing: boolean; detail?: string }> {
    const { data: companies, error: companyError } = await supabase.from("companies").select("*");

    if (companyError) {
      const missing = isMissingCompanyDimensionError(companyError);

      return {
        companyByKey: new Map(),
        error: missing
          ? companyDimensionMissingMessage(companyError.message)
          : `Expense not saved. Company lookup failed: ${companyError.message}`,
        missing,
        detail: companyError.message
      };
    }

    const companyByKey = new Map((companies ?? []).map((company: Company) => [company.company_key, company.id]));

    if (!companyByKey.get("bakery") || !companyByKey.get("cafe")) {
      return {
        companyByKey,
        error: "Expense not saved. Company dimension is missing Atlas or Atlantis seed rows.",
        missing: false
      };
    }

    return { companyByKey, error: null, missing: false };
  }

  async function syncCompanyAllocationRows(
    supabase: BrowserSupabaseClient,
    ownerTable: "expenses",
    ownerId: string,
    allocations: CompanyAllocationDraft[],
    companyByKey: Map<string, string>
  ) {
    if (!validateCompanyAllocations(allocations)) {
      return "Expense not saved. Company split must total 100%.";
    }

    const deleteResult = await supabase.from("company_allocations").delete().eq("owner_table", ownerTable).eq("owner_id", ownerId);
    if (deleteResult.error) {
      return isMissingCompanyDimensionError(deleteResult.error)
        ? companyDimensionMissingMessage(deleteResult.error.message)
        : `Expense not saved. Company allocation reset failed: ${deleteResult.error.message}`;
    }

    const rows = allocations.map((allocation) => ({
      owner_table: ownerTable,
      owner_id: ownerId,
      company_id: companyByKey.get(allocation.companyKey),
      allocation_percent: allocation.allocationPercent,
      updated_at: new Date().toISOString()
    }));

    if (rows.some((row) => !row.company_id)) {
      return "Expense not saved. Company dimension is missing Atlas or Atlantis.";
    }

    const { error } = await supabase.from("company_allocations").insert(rows as CompanyAllocation[]);
    if (!error) return null;

    return isMissingCompanyDimensionError(error)
      ? companyDimensionMissingMessage(error.message)
      : `Expense not saved. Company allocation sync failed: ${error.message}`;
  }

  async function upsertRemoteSupplier(supabase: BrowserSupabaseClient, expense: ExpenseRecord): Promise<{ supplierId: string | null; error: string | null }> {
    const name = expense.supplier.trim();

    if (!name) return { supplierId: null, error: null };

    const { data, error } = await supabase
      .from("suppliers")
      .upsert({ name, category: expense.category, active: true }, { onConflict: "name" })
      .select()
      .single();

    return {
      supplierId: data?.id ?? null,
      error: error?.message ? `Expense not saved. Supplier sync failed: ${error.message}` : null
    };
  }

  async function syncReceiptAttachment(supabase: BrowserSupabaseClient, expense: ExpenseRecord, userId: string) {
    const remoteId = remoteExpenseId(expense);

    const localAttachmentDelete = await supabase.from("attachments").delete().eq("owner_table", "expenses").eq("owner_record_key", expense.id);
    if (localAttachmentDelete.error && !isMissingAttachmentCompatibilityColumn(localAttachmentDelete.error)) {
      return `Expense not saved. Receipt attachment reset failed: ${localAttachmentDelete.error.message}`;
    }

    if (remoteId) {
      const remoteAttachmentDelete = await supabase.from("attachments").delete().eq("owner_table", "expenses").eq("owner_id", remoteId);
      if (remoteAttachmentDelete.error) return `Expense not saved. Receipt attachment reset failed: ${remoteAttachmentDelete.error.message}`;
    }

    if (!expense.receiptStoragePath) return null;

    const fullPayload = {
      owner_table: "expenses",
      owner_id: remoteId ?? null,
      owner_record_key: expense.id,
      file_name: expense.receiptFileName ?? "Expense receipt",
      storage_path: expense.receiptStoragePath,
      public_url: expense.receiptUrl ?? null,
      file_type: "receipt",
      status: expense.receiptStatus === "Attached" ? "uploaded" : "pending",
      uploaded_by: userId
    };
    const { error } = await supabase.from("attachments").insert(fullPayload);

    if (error && isMissingAttachmentCompatibilityColumn(error)) {
      const fallbackPayload = {
        owner_table: fullPayload.owner_table,
        owner_id: remoteId ?? null,
        file_name: fullPayload.file_name,
        storage_path: fullPayload.storage_path,
        file_type: fullPayload.file_type,
        uploaded_by: fullPayload.uploaded_by
      };
      const fallback = await supabase.from("attachments").insert(fallbackPayload);

      return fallback.error?.message ?? null;
    }

    return error?.message ?? null;
  }

  async function deleteRemoteExpenseRecord(expense: ExpenseRecord): Promise<ExpenseDeleteResult> {
    if (!hasBrowserSupabaseEnv()) {
      return { ok: false, status: "Expense not deleted. Supabase environment is required." };
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      return { ok: false, status: "Expense not deleted. Supabase browser client is not configured." };
    }

    const session = await getSupabaseSession(supabase);
    if (!session) {
      return { ok: false, status: "Expense not deleted. Sign in for Supabase delete." };
    }

    const remoteId = remoteExpenseId(expense);

    if (expense.receiptStoragePath?.startsWith(`${expenseReceiptBucket}/`)) {
      const storageDelete = await supabase
        .storage
        .from(expenseReceiptBucket)
        .remove([expense.receiptStoragePath.slice(expenseReceiptBucket.length + 1)]);

      if (storageDelete.error) {
        return { ok: false, status: `Expense not deleted. Receipt file delete failed: ${storageDelete.error.message}` };
      }
    }

    const localAttachmentDelete = await supabase.from("attachments").delete().eq("owner_table", "expenses").eq("owner_record_key", expense.id);
    if (localAttachmentDelete.error && !isMissingAttachmentCompatibilityColumn(localAttachmentDelete.error)) {
      return { ok: false, status: `Expense not deleted. Attachment delete failed: ${localAttachmentDelete.error.message}` };
    }

    if (remoteId) {
      const remoteAttachmentDelete = await supabase.from("attachments").delete().eq("owner_table", "expenses").eq("owner_id", remoteId);
      if (remoteAttachmentDelete.error) {
        return { ok: false, status: `Expense not deleted. Attachment delete failed: ${remoteAttachmentDelete.error.message}` };
      }

      const allocationDelete = await supabase.from("company_allocations").delete().eq("owner_table", "expenses").eq("owner_id", remoteId);
      if (allocationDelete.error && !isMissingCompanyDimensionError(allocationDelete.error)) {
        return { ok: false, status: `Expense not deleted. Company allocation delete failed: ${allocationDelete.error.message}` };
      }

      const expenseDelete = await supabase.from("expenses").delete().eq("id", remoteId);
      if (expenseDelete.error) {
        return { ok: false, status: `Expense not deleted. Supabase expense delete failed: ${expenseDelete.error.message}` };
      }
    }

    const erpDelete = await deleteSupabaseErpRecord(supabase, expense.id);
    await logSupabaseErpRecordAction(supabase, EXPENSE_ROUTE, "expense_deleted", expenseErpRecord(expense), EXPENSE_SOURCE_TABLES);

    return {
      ok: true,
      status: erpDelete.ok ? "Expense deleted from Supabase" : `Expense deleted from Supabase. Route summary pending: ${erpDelete.status}`
    };
  }

  async function uploadReceiptFile(expense: ExpenseRecord, file: File) {
    const objectPath = buildExpenseReceiptStoragePath(expense, file.name);
    const storagePath = `${expenseReceiptBucket}/${objectPath}`;

    if (!hasBrowserSupabaseEnv()) {
      throw new Error("Supabase environment is required for receipt upload.");
    }

    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      throw new Error("Supabase browser client is not configured.");
    }

    const { error } = await supabase
      .storage
      .from(expenseReceiptBucket)
      .upload(objectPath, file, {
        cacheControl: "3600",
        contentType: file.type || "application/octet-stream",
        upsert: true
      });

    if (error) {
      throw new Error(error.message);
    }

    return {
      receiptFileName: file.name,
      receiptStoragePath: storagePath,
      receiptUploadedAt: new Date().toISOString()
    };
  }

  async function viewReceipt(expense: ExpenseRecord) {
    setReceiptViewStatus("");
    const objectPath = receiptObjectPath(expense);

    if (!objectPath && expense.receiptUrl) {
      window.open(expense.receiptUrl, "_blank", "noopener,noreferrer");
      return;
    }

    if (!objectPath) {
      setReceiptViewStatus("No receipt file is attached to this expense.");
      return;
    }

    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setReceiptViewStatus("Supabase is not configured, so this private receipt cannot be opened.");
      return;
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setReceiptViewStatus("Sign in before viewing private receipt files.");
      return;
    }

    const { data, error } = await supabase
      .storage
      .from(expenseReceiptBucket)
      .createSignedUrl(objectPath, 60 * 10);

    if (error || !data?.signedUrl) {
      setReceiptViewStatus(`Receipt view failed: ${error?.message ?? "Signed URL was not returned."}`);
      return;
    }

    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function saveExpense() {
    setReceiptError("");
    setExpenseSyncStatus("Saving expense to Supabase...");
    setIsSaving(true);
    const expenseId = draft.id || nextExpenseId(records.expenses);
    const baseExpense = formToExpense({ ...draft, id: expenseId }, records);
    let expense = baseExpense;

    if (!validateCompanyAllocations(baseExpense.companyAllocations)) {
      setReceiptError("Company split must total 100%.");
      setExpenseSyncStatus("Expense not saved. Company split must total 100%.");
      setIsSaving(false);
      return;
    }

    try {
      if (receiptFile) {
        const receipt = await uploadReceiptFile(baseExpense, receiptFile);

        expense = {
          ...baseExpense,
          ...receipt,
          receiptStatus: "Attached"
        };
      }
    } catch (error) {
      setReceiptError(`Receipt upload failed: ${error instanceof Error ? error.message : "Unknown error"}`);
      setIsSaving(false);
      return;
    }

    const action = draft.id ? "expense_updated" : "expense_created";
    const syncResult = await syncExpenseRecord(action, expense);

    if (syncResult.error) {
      setReceiptError(`Expense save failed: ${syncResult.error}`);
      setExpenseSyncStatus(syncResult.error);
      setIsSaving(false);
      return;
    }

    const savedExpense = syncResult.expense;

    updateRecords((current) => ({
      ...current,
      expenses: draft.id
        ? current.expenses.map((row) => (row.id === draft.id ? savedExpense : row))
        : [...current.expenses, savedExpense]
    }));
    setDraft(emptyExpense);
    setIsFormOpen(false);
    setReceiptFile(null);
    setReceiptPreviewUrl("");
    setExpenseSyncStatus(syncResult.warning ?? "Expense saved to Supabase");
    setIsSaving(false);
  }

  async function deleteExpense(expense: ExpenseRecord) {
    if (!(await confirmDestructiveAction({ itemName: `expense ${expense.date} - ${expense.category}` }))) return;

    setExpenseSyncStatus("Deleting expense from Supabase...");
    const result = await deleteRemoteExpenseRecord(expense);

    if (!result.ok) {
      setExpenseSyncStatus(result.status);
      return;
    }

    updateRecords((current) => ({
      ...current,
      expenses: current.expenses.filter((row) => row.id !== expense.id)
    }));
    if (draft.id === expense.id) {
      setDraft(emptyExpense);
      setIsFormOpen(false);
      setReceiptFile(null);
      setReceiptPreviewUrl("");
    }
    setExpenseSyncStatus(result.status);
  }

  async function toggleApproval(id: string) {
    const currentExpense = records.expenses.find((row) => row.id === id);
    if (!currentExpense) return;

    const updatedExpense = { ...currentExpense, approved: !currentExpense.approved };
    setExpenseSyncStatus(updatedExpense.approved ? "Approving expense in Supabase..." : "Moving expense to draft in Supabase...");
    const result = await syncExpenseRecord(updatedExpense.approved ? "expense_approved" : "expense_moved_to_draft", updatedExpense);

    if (result.error) {
      setExpenseSyncStatus(result.error.replace("Expense not saved", updatedExpense.approved ? "Expense not approved" : "Expense not moved to draft"));
      return;
    }

    updateRecords((current) => ({
      ...current,
      expenses: current.expenses.map((row) => (row.id === id ? result.expense : row))
    }));
    setExpenseSyncStatus(result.warning ?? (updatedExpense.approved ? "Expense approved in Supabase" : "Expense moved to draft in Supabase"));
  }

  async function togglePayment(id: string) {
    const currentExpense = records.expenses.find((row) => row.id === id);
    if (!currentExpense) return;

    const paid = !currentExpense.paid;
    const updatedExpense = {
      ...currentExpense,
      paid,
      paidAt: paid ? currentExpense.paidAt ?? new Date().toISOString() : undefined
    };
    setExpenseSyncStatus(paid ? "Marking expense paid in Supabase..." : "Marking expense unpaid in Supabase...");
    const result = await syncExpenseRecord(paid ? "expense_marked_paid" : "expense_marked_unpaid", updatedExpense);

    if (result.error) {
      setExpenseSyncStatus(result.error.replace("Expense not saved", paid ? "Expense not marked paid" : "Expense not marked unpaid"));
      return;
    }

    updateRecords((current) => ({
      ...current,
      expenses: current.expenses.map((row) => (row.id === id ? result.expense : row))
    }));
    setExpenseSyncStatus(result.warning ?? (paid ? "Expense marked paid in Supabase" : "Expense marked unpaid in Supabase"));
  }

  function openCreateExpense() {
    setDraft(emptyExpense);
    setReceiptFile(null);
    setReceiptPreviewUrl("");
    setReceiptError("");
    setIsFormOpen(true);
  }

  function openEditExpense(expense: ExpenseRecord) {
    setDraft(expenseToForm(expense));
    setReceiptFile(null);
    setReceiptPreviewUrl("");
    setReceiptError("");
    setIsFormOpen(true);
  }

  function updateReceiptFile(file: File | null) {
    setReceiptFile(file);
    setReceiptError("");
    setDraft((current) => ({
      ...current,
      receiptStatus: file || current.receiptFileName || current.receiptStoragePath || current.receiptUrl ? "Attached" : "Missing",
      receiptFileName: file?.name ?? current.receiptFileName,
      receiptStoragePath: file ? undefined : current.receiptStoragePath,
      receiptUrl: file ? undefined : current.receiptUrl,
      receiptUploadedAt: file ? undefined : current.receiptUploadedAt
    }));
  }

  return (
    <div className="grid gap-6">
      <section className="mobile-metrics grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard detail={`${filteredExpenses.length} expense records in the table`} label="Captured Expenses" value={money(filteredExpenseSummary.capturedTotal)} />
        <MetricCard detail="Approved records in the table" label="P&L Expenses" tone="warn" value={money(filteredExpenseSummary.approvedTotal)} />
        <MetricCard detail="Draft or unapproved records in the table" label="Pending Approval" tone="warn" value={money(filteredExpenseSummary.pendingTotal)} />
        <MetricCard detail="Receipt coverage in the table" label="Receipt Coverage" tone="good" value={`${filteredExpenseSummary.receiptCoveragePercent}%`} />
      </section>

      <section className="grid gap-6">
        <Card className="rounded-[1.75rem]">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground" aria-live="polite">{filteredExpenses.length} expenses</p>
            <Button className="ml-auto shrink-0" data-testid="create-expense-button" onClick={openCreateExpense} size="sm">
              <RiAddLine data-icon="inline-start" />
              Create expense
            </Button>
          </CardHeader>
          <CardContent className="grid gap-3">
            {expenseSyncStatus ? <p className="text-sm font-medium text-muted-foreground">{expenseSyncStatus}</p> : null}
            {receiptViewStatus ? <p className="text-sm font-medium text-destructive">{receiptViewStatus}</p> : null}
            <div
              className="flex min-w-0 gap-2 overflow-x-auto pb-2 [scrollbar-width:thin] [&>select]:w-[140px] [&>select]:shrink-0 md:grid md:grid-cols-2 md:overflow-visible md:pb-0 md:[&>select]:w-full xl:grid-cols-[140px_170px_160px_140px_140px_140px_minmax(170px,1fr)]"
              data-testid="expense-table-filters"
              role="group"
              aria-label="Expense filters; scroll horizontally for more filters on phone"
            >
              <NativeSelect label="Filter expenses by month" onChange={setActiveMonth} value={activeMonth}>
                <option value="all">All months</option>
                {monthTabs.filter((month) => month !== "all").map((month) => (
                  <option key={month} value={month}>{monthTabLabel(month)}</option>
                ))}
              </NativeSelect>
              <NativeSelect label="Filter expenses by company" onChange={setCompanyFilter} value={companyFilter}>
                <option value="all">All companies</option>
                {companyOptions.map((company) => <option key={company} value={company}>{company}</option>)}
              </NativeSelect>
              <NativeSelect label="Filter expenses by supplier" onChange={setSupplierFilter} value={supplierFilter}>
                <option value="all">All suppliers</option>
                {expenseSupplierOptions.map((supplier) => <option key={supplier} value={supplier}>{supplier}</option>)}
              </NativeSelect>
              <NativeSelect label="Filter expenses by receipt" onChange={setReceiptFilter} value={receiptFilter}>
                <option value="all">All receipts</option>
                <option value="attached">Attached</option>
                <option value="missing">Missing</option>
              </NativeSelect>
              <NativeSelect label="Filter expenses by P&amp;L status" onChange={setApprovalFilter} value={approvalFilter}>
                <option value="all">All P&amp;L</option>
                <option value="approved">Approved</option>
                <option value="draft">Draft</option>
              </NativeSelect>
              <NativeSelect label="Filter expenses by payment" onChange={setPaymentFilter} value={paymentFilter}>
                <option value="all">All payments</option>
                <option value="paid">Paid</option>
                <option value="unpaid">Unpaid</option>
              </NativeSelect>
              <Input
                aria-label="Search expenses"
                className="order-first h-9 w-40 shrink-0 md:order-none md:w-full"
                onChange={(event) => setExpenseSearch(event.target.value)}
                placeholder="Search expense"
                value={expenseSearch}
              />
            </div>
            <div className="grid gap-3 md:hidden" aria-label="Expense records">
              {filteredExpenses.map((expense) => (
                <article className="min-w-0 rounded-2xl border bg-background p-3 shadow-sm" key={expense.id} aria-label={`${expense.date} ${expense.supplier || expense.category} expense`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 pt-1">
                      <h3 className="break-words text-sm font-semibold leading-5">{expense.supplier || expense.category}</h3>
                      <time className="mt-1 block text-xs text-muted-foreground" dateTime={expense.date}>{expenseDateLabel(expense.date)}</time>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button className="-mr-1 -mt-1 size-11 shrink-0" size="icon" variant="ghost" aria-label={`Actions for ${expense.date} ${expense.supplier || expense.category}`}>
                          <RiMore2Fill aria-hidden="true" className="size-5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-52">
                        <DropdownMenuLabel>Expense actions</DropdownMenuLabel>
                        <DropdownMenuItem onSelect={() => void togglePayment(expense.id)}><RiCheckboxCircleLine />{expense.paid ? "Mark unpaid" : "Mark paid"}</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void toggleApproval(expense.id)}><RiCheckboxCircleLine />{expense.approved ? "Move to draft" : "Approve for P&L"}</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => void deleteExpense(expense)}><RiDeleteBinLine />Delete expense</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="whitespace-nowrap text-xl font-semibold tabular-nums">{moneyWithCents(expense.amount)}</p>
                    {expense.supplier ? <span className="rounded-lg bg-muted/60 px-2 py-1 text-xs text-muted-foreground">{expense.category}</span> : null}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge variant="outline" className={expense.approved ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-slate-50 text-slate-700"}>{expense.approved ? "P&L approved" : "Draft"}</Badge>
                    <Badge variant="outline" className={expense.paid ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}>{expense.paid ? "Paid" : "Unpaid"}</Badge>
                  </div>
                  <p className="mt-2 break-words text-xs leading-5 text-muted-foreground">{allocationLabel(expense.companyAllocations ?? defaultCompanyAllocations)}</p>
                  {expense.notes ? <p className="mt-2 whitespace-pre-line break-words text-sm leading-5 text-muted-foreground">{expense.notes}</p> : null}
                  <div className="mt-3 flex min-w-0 items-center justify-between gap-3 border-t pt-3">
                    {canViewReceipt(expense) ? (
                      <ReceiptPreview
                        compact
                        expense={expense}
                        onOpen={() => void viewReceipt(expense)}
                        previewUrl={receiptPreviewUrls[expense.id]}
                      />
                    ) : <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"><RiFileTextLine aria-hidden="true" className="size-4 shrink-0" />No receipt</span>}
                    <Button className="shrink-0" onClick={() => openEditExpense(expense)} size="sm" variant="outline">
                      <RiEditLine data-icon="inline-start" />Edit
                    </Button>
                  </div>
                </article>
              ))}
              {filteredExpenses.length === 0 ? (
                <div className="rounded-2xl border border-dashed bg-background p-4 text-sm text-muted-foreground">
                  No expenses match these filters.
                </div>
              ) : null}
            </div>

            <div className="hidden overflow-x-auto rounded-2xl border md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Expense</TableHead>
                    <TableHead>Company</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead>Receipt</TableHead>
                    <TableHead>P&amp;L status</TableHead>
                    <TableHead>Payment</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredExpenses.map((expense) => (
                    <TableRow key={expense.id}>
                      <TableCell className="whitespace-normal">
                        <div className="font-medium">{expense.date} - {expense.category}</div>
                        <div className="text-sm text-muted-foreground">{expense.notes || "No notes"}</div>
                      </TableCell>
                      <TableCell>{allocationLabel(expense.companyAllocations ?? defaultCompanyAllocations)}</TableCell>
                      <TableCell>{expense.supplier || "No supplier"}</TableCell>
                      <TableCell className="whitespace-normal">
                        <ReceiptPreview
                          expense={expense}
                          onOpen={() => void viewReceipt(expense)}
                          previewUrl={receiptPreviewUrls[expense.id]}
                        />
                      </TableCell>
                      <TableCell>
                        <Badge variant={expense.approved ? "secondary" : "default"}>
                          {expense.approved ? "P&L approved" : "Draft"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Button
                          aria-label={`${expense.paid ? "Mark unpaid" : "Mark paid"} ${expense.date} ${expense.category}`}
                          onClick={() => void togglePayment(expense.id)}
                          size="xs"
                          variant={expense.paid ? "secondary" : "outline"}
                        >
                          {expense.paid ? "Paid" : "Unpaid"}
                        </Button>
                      </TableCell>
                      <TableCell className="text-right font-semibold">{moneyWithCents(expense.amount)}</TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <Button onClick={() => openEditExpense(expense)} size="sm" variant="outline">
                            <RiEditLine data-icon="inline-start" />
                            Edit
                          </Button>
                          <Button onClick={() => void toggleApproval(expense.id)} size="sm" variant="outline">
                            <RiCheckboxCircleLine data-icon="inline-start" />
                            {expense.approved ? "Move draft" : "Approve"}
                          </Button>
                          <Button onClick={() => void deleteExpense(expense)} size="sm" variant="destructive">
                            <RiDeleteBinLine data-icon="inline-start" />
                            Delete
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredExpenses.length === 0 ? (
                    <TableRow>
                      <TableCell className="py-8 text-center text-sm text-muted-foreground" colSpan={8}>
                        No expenses match these filters.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </section>

      <FormDialog
        closeLabel="Close expense form"
        description="Save the expense, payment state, receipt and P&L approval together."
        onClose={() => setIsFormOpen(false)}
        open={isFormOpen}
        testId="expense-form-dialog"
        title={draft.id ? "Edit Expense" : "Create Expense"}
        widthClassName="max-w-2xl"
      >
            <section className="grid gap-4 rounded-2xl border bg-background p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Date">
                  <Input type="date" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} />
                </Field>
                <Field label="Category">
                  <NativeSelect label="Expense category" value={draft.category} onChange={(value) => setDraft({ ...draft, category: value })}>
                    {expenseCategories.map((category) => <option key={category}>{category}</option>)}
                  </NativeSelect>
                </Field>
                <Field label="Supplier">
                  <SupplierPicker
                    onSearch={(value) => setDraft({ ...draft, supplier: value })}
                    onSelect={(supplier) => setDraft({
                      ...draft,
                      supplier: supplier.name,
                      category: supplier.category && expenseCategories.includes(supplier.category) ? supplier.category : draft.category
                    })}
                    suppliers={supplierOptions}
                    value={draft.supplier}
                  />
                </Field>
                <Field label="Amount">
                  <div className="flex h-9 overflow-hidden rounded-4xl border border-input bg-input/30 transition-colors focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                    <span className="flex h-full w-12 shrink-0 items-center justify-center border-r border-input text-sm font-medium leading-none text-muted-foreground">RM</span>
                    <input
                      aria-label="Expense amount"
                      className="h-full min-w-0 flex-1 bg-transparent px-3 text-right text-sm font-medium tabular-nums outline-none"
                      inputMode="decimal"
                      onBlur={() => setDraft((current) => ({ ...current, amount: formatMoneyInput(current.amount) }))}
                      onChange={(event) => setDraft((current) => ({ ...current, amount: normalizeMoneyDraft(event.target.value) }))}
                      placeholder="0.00"
                      value={draft.amount}
                    />
                  </div>
                </Field>
                <Field label="Receipt">
                  <div className="grid gap-2 rounded-3xl border border-input bg-input/30 p-3">
                    <label className="flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-4xl border border-dashed border-border bg-background/60 px-3 text-sm font-medium">
                      <RiUploadCloud2Line data-icon="inline-start" />
                      <span>{receiptFile || canViewReceipt(draft) ? "Replace receipt" : "Upload receipt"}</span>
                      <Input
                        accept="image/*,application/pdf"
                        className="sr-only"
                        data-testid="expense-receipt-input"
                        onChange={(event) => updateReceiptFile(event.target.files?.[0] ?? null)}
                        type="file"
                      />
                    </label>
                    {receiptPreviewUrl || canViewReceipt(draft) ? (
                      <div aria-label="Receipt upload preview" className="rounded-2xl border bg-background p-2" data-testid="expense-receipt-preview">
                        <ReceiptPreview
                          actionLabel="View upload"
                          expense={draft}
                          onOpen={() => {
                            if (receiptPreviewUrl) {
                              window.open(receiptPreviewUrl, "_blank", "noopener,noreferrer");
                              return;
                            }

                            void viewReceipt(formToExpense(draft, records));
                          }}
                          previewUrl={receiptPreviewUrl || receiptPreviewUrls[draft.id]}
                        />
                      </div>
                    ) : <span className="text-xs text-muted-foreground">No receipt file selected</span>}
                  </div>
                </Field>
                <Field label="Company split">
                  <div className="grid gap-2 rounded-3xl border border-input bg-input/30 p-3">
                    <NativeSelect
                      label="Company split"
                      value={draft.companySplitMode}
                      onChange={(value) => {
                        const mode = value as CompanySplitMode;
                        setDraft({
                          ...draft,
                          companySplitMode: mode,
                          bakeryPercent: mode === "bakery" ? "100" : mode === "cafe" ? "0" : draft.bakeryPercent,
                          cafePercent: mode === "cafe" ? "100" : mode === "bakery" ? "0" : draft.cafePercent
                        });
                      }}
                    >
                      <option value="bakery">Atlas 100%</option>
                      <option value="cafe">Atlantis 100%</option>
                      <option value="custom">Custom split</option>
                    </NativeSelect>
                    {draft.companySplitMode === "custom" ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                          <span>Atlas company %</span>
                          <Input
                            aria-label="Atlas company allocation percent"
                            inputMode="decimal"
                            onChange={(event) => setDraft({ ...draft, bakeryPercent: event.target.value })}
                            placeholder="0"
                            value={draft.bakeryPercent}
                          />
                        </label>
                        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                          <span>Atlantis company %</span>
                          <Input
                            aria-label="Atlantis company allocation percent"
                            inputMode="decimal"
                            onChange={(event) => setDraft({ ...draft, cafePercent: event.target.value })}
                            placeholder="0"
                            value={draft.cafePercent}
                          />
                        </label>
                      </div>
                    ) : null}
                    <p className="text-xs text-muted-foreground">Split must total 100% before saving.</p>
                  </div>
                </Field>
                <CheckField checked={draft.approved} label="Approved for P&L" onChange={(checked) => setDraft({ ...draft, approved: checked })} />
                <CheckField
                  checked={draft.paid}
                  label="Paid"
                  onChange={(checked) => setDraft({
                    ...draft,
                    paid: checked,
                    paidAt: checked ? draft.paidAt ?? new Date().toISOString() : undefined
                  })}
                />
              </div>
              {receiptError ? <p className="text-sm font-medium text-destructive">{receiptError}</p> : null}
              <Field label="Notes">
                <Textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
              </Field>
              <div className="grid grid-cols-2 gap-2 sm:flex">
                <Button disabled={isSaving} onClick={saveExpense}>
                  <RiSave3Line data-icon="inline-start" />
                  {isSaving ? "Saving..." : "Save expense"}
                </Button>
                <Button onClick={() => setIsFormOpen(false)} disabled={isSaving} variant="outline">
                  Cancel
                </Button>
              </div>
            </section>
      </FormDialog>
    </div>
  );
}
