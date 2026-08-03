"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine,
  RiBankCardLine,
  RiDeleteBinLine,
  RiDownloadLine,
  RiEditLine,
  RiFileList3Line,
  RiSave3Line
} from "@remixicon/react";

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
import { cateringJobs, money } from "@/data/onesystem";
import { FormDialog } from "@/components/onesystem/form-dialog";
import {
  allocationsFromMode,
  allocationLabel,
  allocationsFromRemoteRows,
  defaultCompanyAllocations,
  percentForCompany,
  splitModeFromAllocations,
  validateCompanyAllocations,
  type CompanyAllocation,
  type CompanySplitMode
} from "@/lib/onesystem/company-allocation";
import {
  clientToPeopleCrmPerson,
  isRemotePeopleCrmId,
  loadLocalPeopleCrm,
  personDisplayName,
  saveLocalPeopleCrm,
  seedPeopleCrm,
  type PeopleCrmPerson
} from "@/lib/onesystem/people-crm";
import {
  filterProductCatalog,
  loadLocalProductCatalog,
  productDisplayName,
  type ProductCatalogItem
} from "@/lib/onesystem/product-catalog";
import {
  atlantisEventShare,
  atlasEventShare,
  eventCustomerSources,
  eventSalesTypes,
  loadLocalEventSales,
  makeEventSalesId,
  saveLocalEventSales,
  todayIso,
  type EventCustomerSource,
  type EventSaleRow,
  type EventSalesType
} from "@/lib/onesystem/event-sales";
import {
  type EditableErpRecord,
  getSupabaseSession,
  loadLocalErpRecords,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import { downloadQuotationPdf } from "@/lib/onesystem/quotation-pdf";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";
import type { ApprovalStatus, Client, Company } from "@/lib/db/types";

export type PipelineStatus = "enquiry" | "quoted" | "confirmed" | "production" | "delivered" | "balance_due" | "invoiced" | "completed" | "cancelled";

export type SalesJob = {
  id: string;
  remoteId?: string;
  jobRef: string;
  clientId?: string;
  client: string;
  eventDate: string;
  eventType: string;
  totalAmount: number;
  depositAmount: number;
  depositPaid: boolean;
  balanceAmount: number;
  balancePaid: boolean;
  status: PipelineStatus;
  invoiceIssued: boolean;
  deliveryStatus: string;
  quotationRef: string;
  quotationStatus: ApprovalStatus;
  quotationDiscount: number;
  notes: string;
  companyAllocations: CompanyAllocation[];
  updatedAt: string;
};

type SalesDraft = {
  id: string;
  jobRef: string;
  clientId: string;
  client: string;
  productId: string;
  quantity: string;
  unitPrice: string;
  eventDate: string;
  eventType: string;
  totalAmount: string;
  depositAmount: string;
  depositPaid: boolean;
  balanceAmount: string;
  balancePaid: boolean;
  status: PipelineStatus;
  deliveryStatus: string;
  quotationRef: string;
  quotationStatus: ApprovalStatus;
  quotationDiscount: string;
  companySplitMode: CompanySplitMode;
  bakeryPercent: string;
  cafePercent: string;
  notes: string;
};

export const SALES_STORAGE_KEY = "atlas-maison-sales-pipeline";
export const SALES_ROUTE = "/sales";
export const CATERING_ROUTE = "/catering";
export const SALES_SOURCE_TABLES = ["clients", "enquiries", "catering_jobs", "company_allocations", "companies", "quotations", "payment_milestones", "invoices", "delivery_tasks"];

export const statusOptions: PipelineStatus[] = ["enquiry", "quoted", "confirmed", "production", "delivered", "balance_due", "invoiced", "completed", "cancelled"];
const quotationStatusOptions: ApprovalStatus[] = ["draft", "pending", "approved", "rejected", "voided"];
const jobFormSteps = [
  { key: "crm", label: "CRM" },
  { key: "product", label: "Product" },
  { key: "quotation", label: "Quotation" },
  { key: "fulfillment", label: "Payment & delivery" }
] as const;

type JobFormStep = typeof jobFormSteps[number]["key"];
type AllocationSyncResult = null | {
  level: "warning" | "error";
  message: string;
};

const emptyDraft: SalesDraft = {
  id: "",
  jobRef: "",
  clientId: "",
  client: "",
  productId: "",
  quantity: "1",
  unitPrice: "0",
  eventDate: "2026-06-14",
  eventType: "Corporate",
  totalAmount: "0",
  depositAmount: "0",
  depositPaid: false,
  balanceAmount: "0",
  balancePaid: false,
  status: "enquiry",
  deliveryStatus: "pending",
  quotationRef: "",
  quotationStatus: "draft",
  quotationDiscount: "0",
  companySplitMode: "bakery",
  bakeryPercent: "100",
  cafePercent: "0",
  notes: ""
};

export function seedRows(): SalesJob[] {
  const people = seedPeopleCrm();

  return cateringJobs.map((job, index) => ({
    id: `sales-seed-${index + 1}`,
    jobRef: job.jobRef,
    clientId: people.find((person) => person.name === job.client)?.id,
    client: job.client,
    eventDate: job.eventDate,
    eventType: job.eventType,
    totalAmount: job.totalAmount,
    depositAmount: job.depositAmount,
    depositPaid: job.depositPaid,
    balanceAmount: job.balanceAmount,
    balancePaid: job.balancePaid,
    status: normalizeStatus(job.status),
    invoiceIssued: job.status.toLowerCase().includes("invoice") || job.balancePaid,
    deliveryStatus: job.status.toLowerCase() === "delivered" ? "delivered" : "pending",
    quotationRef: `${job.jobRef}-QUOTE`,
    quotationStatus: normalizeStatus(job.status) === "quoted" || normalizeStatus(job.status) === "enquiry" ? "draft" : "approved",
    quotationDiscount: 0,
    companyAllocations: defaultCompanyAllocations,
    notes: "Seed catering pipeline row",
    updatedAt: "2026-06-14T00:00:00.000Z"
  }));
}

export function normalizeStatus(status: string): PipelineStatus {
  const normalized = status.toLowerCase().replace(/\s+/g, "_");

  if (statusOptions.includes(normalized as PipelineStatus)) {
    return normalized as PipelineStatus;
  }

  if (normalized === "delivered") return "delivered";
  if (normalized === "confirmed") return "confirmed";
  if (normalized === "quoted") return "quoted";
  return "enquiry";
}

export function makeSalesId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `sales-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `sales-${Date.now().toString(36)}`;
}

function normalizeQuotationStatus(status: string | null | undefined): ApprovalStatus {
  return quotationStatusOptions.includes(status as ApprovalStatus) ? status as ApprovalStatus : "draft";
}

export function nextJobRef(rows: SalesJob[]) {
  return `CAT-2026-${String(rows.length + 1).padStart(3, "0")}`;
}

export function numberValue(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function loadLocalSales() {
  if (typeof window === "undefined") {
    return seedRows();
  }

  const raw = window.localStorage.getItem(SALES_STORAGE_KEY);

  if (!raw) {
    return seedRows();
  }

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as SalesJob[] : seedRows();
  } catch {
    return seedRows();
  }
}

export function saveLocalSales(rows: SalesJob[]) {
  window.localStorage.setItem(SALES_STORAGE_KEY, JSON.stringify(rows));
}

function remoteJobToSalesJob(
  row: {
    id: string;
    job_ref: string;
    client_name: string;
    client_id: string | null;
    event_date: string | null;
    event_type: string;
    total_amount: number;
    deposit_amount: number;
    balance_amount: number;
    deposit_paid_at: string | null;
    balance_paid_at: string | null;
    status: string;
    notes: string | null;
    created_at: string;
  },
  deliveryStatus = "pending",
  companyAllocations = defaultCompanyAllocations,
  quotation?: {
    quotation_ref: string | null;
    status: string | null;
    discount: number | null;
  }
): SalesJob {
  const depositPaid = Boolean(row.deposit_paid_at);
  const balancePaid = Boolean(row.balance_paid_at);

  return {
    id: `sales-remote-${row.id}`,
    remoteId: String(row.id),
    jobRef: row.job_ref,
    clientId: row.client_id ? String(row.client_id) : undefined,
    client: row.client_name,
    eventDate: row.event_date ?? "",
    eventType: row.event_type,
    totalAmount: Number(row.total_amount ?? 0),
    depositAmount: Number(row.deposit_amount ?? 0),
    depositPaid,
    balanceAmount: Number(row.balance_amount ?? 0),
    balancePaid,
    status: balancePaid ? "completed" : normalizeStatus(row.status),
    invoiceIssued: balancePaid || normalizeStatus(row.status) === "invoiced",
    deliveryStatus,
    quotationRef: quotation?.quotation_ref || `${row.job_ref}-QUOTE`,
    quotationStatus: normalizeQuotationStatus(quotation?.status),
    quotationDiscount: Number(quotation?.discount ?? 0),
    companyAllocations,
    notes: row.notes ?? "",
    updatedAt: row.created_at
  };
}

function jobToDraft(job: SalesJob): SalesDraft {
  const companySplitMode = splitModeFromAllocations(job.companyAllocations ?? defaultCompanyAllocations);

  return {
    id: job.id,
    jobRef: job.jobRef,
    clientId: job.clientId ?? "",
    client: job.client,
    productId: "",
    quantity: "1",
    unitPrice: String(job.totalAmount),
    eventDate: job.eventDate,
    eventType: job.eventType,
    totalAmount: String(job.totalAmount),
    depositAmount: String(job.depositAmount),
    depositPaid: job.depositPaid,
    balanceAmount: String(job.balanceAmount),
    balancePaid: job.balancePaid,
    status: job.status,
    deliveryStatus: job.deliveryStatus,
    quotationRef: job.quotationRef || `${job.jobRef}-QUOTE`,
    quotationStatus: job.quotationStatus ?? "draft",
    quotationDiscount: String(job.quotationDiscount ?? 0),
    companySplitMode,
    bakeryPercent: String(percentForCompany(job.companyAllocations ?? defaultCompanyAllocations, "bakery")),
    cafePercent: String(percentForCompany(job.companyAllocations ?? defaultCompanyAllocations, "cafe")),
    notes: job.notes
  };
}

export function outstanding(job: SalesJob) {
  return (job.depositPaid ? 0 : job.depositAmount) + (job.balancePaid ? 0 : job.balanceAmount);
}

export function jobStatusLabel(job: SalesJob) {
  if (job.balancePaid) return "Paid";
  if (job.depositPaid && !job.balancePaid) return "Balance due";
  if (!job.depositPaid && job.status !== "enquiry") return "Deposit due";
  return job.status.replaceAll("_", " ");
}

export function statusClass(job: SalesJob) {
  if (job.balancePaid || job.status === "completed") return "bg-emerald-50 text-emerald-700";
  if (job.status === "cancelled") return "bg-red-50 text-red-700";
  if (outstanding(job) > 0) return "bg-amber-50 text-amber-800";
  return "bg-blue-50 text-blue-700";
}

export function salesSummaryRecord(rows: SalesJob[], route: string): EditableErpRecord {
  const outstandingAmount = rows.reduce((sum, job) => sum + outstanding(job), 0);
  const activeJobs = rows.filter((job) => job.status !== "completed" && job.status !== "cancelled");
  const latest = rows[0];

  return {
    id: route === SALES_ROUTE ? "SALES-PIPELINE" : "CATERING-PIPELINE",
    title: latest?.client ?? "Sales pipeline",
    subtitle: `${activeJobs.length} active jobs, ${money(outstandingAmount)} receivable`,
    status: outstandingAmount ? "Review" : "Active",
    owner: outstandingAmount ? "Manager" : "Staff",
    nextAction: outstandingAmount ? "Collect deposit or balance" : "Confirm next catering stage",
    editableBy: "Manager",
    lockState: "Invoice locks after paid",
    amount: money(outstandingAmount),
    updatedAt: new Date().toISOString(),
    source: "admin"
  };
}

export function publishRouteSummary(route: string, rows: SalesJob[]) {
  const records = loadLocalErpRecords(route, []);
  const record = salesSummaryRecord(rows, route);
  const merged = [record, ...records.filter((item) => item.id !== record.id)];
  saveLocalErpRecords(route, merged);
  return record;
}

export function publishSalesRouteSummaries(rows: SalesJob[]) {
  const salesRecord = publishRouteSummary(SALES_ROUTE, rows);
  publishRouteSummary(CATERING_ROUTE, rows);
  return salesRecord;
}

async function syncSalesRouteSummaries(
  supabase: NonNullable<ReturnType<typeof createBrowserSupabaseClient>>,
  rows: SalesJob[],
  action: string
) {
  const routeRecords = [
    { route: SALES_ROUTE, record: salesSummaryRecord(rows, SALES_ROUTE) },
    { route: CATERING_ROUTE, record: salesSummaryRecord(rows, CATERING_ROUTE) }
  ];

  const results = await Promise.all(routeRecords.map(async ({ route, record }) => {
    const erpResult = await upsertSupabaseErpRecord(supabase, route, record, SALES_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, route, action, record, SALES_SOURCE_TABLES);
    }

    return erpResult;
  }));

  return {
    ok: results.every((result) => result.ok),
    status: results.find((result) => !result.ok)?.status ?? "Sales route summaries synced."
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

function CrmPersonPicker({
  people,
  selectedPerson,
  search,
  onSearch,
  onSelect
}: {
  people: PeopleCrmPerson[];
  selectedPerson?: PeopleCrmPerson;
  search: string;
  onSearch: (value: string) => void;
  onSelect: (clientId: string) => void;
}) {
  const needle = search.trim().toLowerCase();
  const filteredPeople = people
    .filter((person) => {
      if (!needle) return true;

      return [person.name, person.company, person.phone, person.email]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    })
    .slice(0, 6);

  return (
    <div className="grid gap-2 md:col-span-2 xl:col-span-3">
      <Input
        aria-label="Search CRM person"
        onChange={(event) => onSearch(event.target.value)}
        placeholder="Search CRM person"
        value={search}
      />
      <div className="max-h-52 overflow-y-auto rounded-2xl border bg-background p-2">
        {filteredPeople.length ? filteredPeople.map((person) => {
          const personId = person.remoteId ?? person.id;
          const active = selectedPerson && (selectedPerson.remoteId ?? selectedPerson.id) === personId;

          return (
            <button
              aria-label={`Select CRM person ${personDisplayName(person)}`}
              className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-muted ${active ? "bg-primary/10 text-primary" : ""}`}
              key={personId}
              onClick={() => onSelect(personId)}
              type="button"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{personDisplayName(person)}</span>
                <span className="block truncate text-xs text-muted-foreground">{person.phone || "No phone"} - {person.email || "No email"}</span>
              </span>
              {active ? <Badge variant="secondary">Selected</Badge> : null}
            </button>
          );
        }) : (
          <div className="grid gap-2 px-3 py-2 text-sm text-muted-foreground">
            <span>No CRM people match this search.</span>
            <Link className="font-medium text-primary hover:underline" href="/crm">Create person in CRM</Link>
          </div>
        )}
      </div>
    </div>
  );
}

function ProductCatalogPicker({
  products,
  selectedProduct,
  search,
  onSearch,
  onSelect
}: {
  products: ProductCatalogItem[];
  selectedProduct?: ProductCatalogItem;
  search: string;
  onSearch: (value: string) => void;
  onSelect: (product: ProductCatalogItem) => void;
}) {
  const filteredProducts = filterProductCatalog(products.filter((product) => product.active), search).slice(0, 8);

  return (
    <div className="grid gap-2 md:col-span-2 xl:col-span-3">
      <Input
        aria-label="Search product catalog"
        onChange={(event) => onSearch(event.target.value)}
        placeholder="Search product"
        value={search}
      />
      <div className="max-h-56 overflow-y-auto rounded-2xl border bg-background p-2">
        {filteredProducts.length ? filteredProducts.map((product) => {
          const active = selectedProduct?.id === product.id;

          return (
            <button
              aria-label={`Select product ${productDisplayName(product)}`}
              className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-muted ${active ? "bg-primary/10 text-primary" : ""}`}
              key={product.id}
              onClick={() => onSelect(product)}
              type="button"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{productDisplayName(product)}</span>
                <span className="block truncate text-xs text-muted-foreground">{product.category} - RM {product.price} - {product.variants.length ? `${product.variants.length} variants` : "Base item"}</span>
              </span>
              {active ? <Badge variant="secondary">Selected</Badge> : null}
            </button>
          );
        }) : (
          <div className="grid gap-2 px-3 py-2 text-sm text-muted-foreground">
            <span>No product matches this search.</span>
            <Link className="font-medium text-primary hover:underline" href="/product">Manage products</Link>
          </div>
        )}
      </div>
    </div>
  );
}

type SalesPipelineConsoleProps = {
  mode?: "sales" | "catering";
  testId?: string;
};

export function SalesPipelineConsole({ mode = "sales", testId = "sales-pipeline-console" }: SalesPipelineConsoleProps = {}) {
  const isCatering = mode === "catering";
  const moduleLabel = isCatering ? "catering CRM" : "sales pipeline";
  const title = isCatering ? "Catering CRM Console" : "Sales Pipeline Console";
  const description = isCatering
    ? "Create catering jobs, move them through quotation, production, delivery and payment, then keep AR visible to the Command Center."
    : "Capture catering enquiries, confirm deposits, issue invoices and keep receivables visible to the Command Center.";
  const [rows, setRows] = useState<SalesJob[]>(() => seedRows());
  const [crmPeople, setCrmPeople] = useState<PeopleCrmPerson[]>(() => loadLocalPeopleCrm());
  const [productCatalog, setProductCatalog] = useState<ProductCatalogItem[]>(() => loadLocalProductCatalog());
  const [draft, setDraft] = useState<SalesDraft>(emptyDraft);
  const [formStep, setFormStep] = useState<JobFormStep>("crm");
  const [crmSearch, setCrmSearch] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? `Supabase ${moduleLabel} sync ready` : `Local ${moduleLabel} active`);
  const [eventRows, setEventRows] = useState<EventSaleRow[]>(() => loadLocalEventSales());
  const [eventDate, setEventDate] = useState(todayIso());
  const [eventDraft, setEventDraft] = useState<{
    date: string;
    type: EventSalesType;
    amount: string;
    customerSource: EventCustomerSource;
  }>({
    date: todayIso(),
    type: "Catering",
    amount: "",
    customerSource: "Atlantis"
  });

  useEffect(() => {
    let active = true;
    const localRows = loadLocalSales();
    setRows(localRows);
    setEventRows(loadLocalEventSales());
    setProductCatalog(loadLocalProductCatalog());
    publishSales(localRows);

    async function loadRemoteSales() {
      const supabase = createBrowserSupabaseClient();
      const session = supabase ? await getSupabaseSession(supabase) : null;

      if (!supabase || !session) {
        return;
      }

      const [jobResult, deliveryResult, companyResult, allocationResult, quotationResult, clientResult] = await Promise.all([
        supabase
          .from("catering_jobs")
          .select("id,job_ref,client_id,client_name,event_date,event_type,total_amount,deposit_amount,balance_amount,deposit_paid_at,balance_paid_at,status,notes,created_at")
          .order("event_date", { ascending: false }),
        supabase
          .from("delivery_tasks")
          .select("catering_job_id,status"),
        supabase.from("companies").select("*"),
        supabase.from("company_allocations").select("*").eq("owner_table", "catering_jobs"),
        supabase.from("quotations").select("catering_job_id,quotation_ref,status,discount"),
        supabase.from("clients").select("*").order("created_at", { ascending: false })
      ]);

      if (!active) return;

      if (jobResult.error) {
        setSyncStatus(`${isCatering ? "Catering" : "Sales"} jobs not loaded. Supabase catering_jobs read failed: ${jobResult.error.message}`);
        return;
      }

      const deliveryByJobId = new Map((deliveryResult.data ?? []).map((task) => [String(task.catering_job_id), String(task.status ?? "pending")]));
      const quotationByJobId = new Map((quotationResult.data ?? []).map((quotation) => [String(quotation.catering_job_id), quotation]));
      const companyKeyById = new Map((companyResult.data ?? []).map((company: Company) => [company.id, company.company_key]));
      const allocationsByJobId = new Map<string, CompanyAllocation[]>();
      const peopleRows = (clientResult.data ?? []).map((client: Client) => clientToPeopleCrmPerson(client));

      for (const allocation of allocationResult.data ?? []) {
        const companyKey = companyKeyById.get(allocation.company_id);
        if (companyKey !== "bakery" && companyKey !== "cafe") continue;
        const current = allocationsByJobId.get(allocation.owner_id) ?? [];
        allocationsByJobId.set(allocation.owner_id, [
          ...current,
          { companyKey, allocationPercent: Number(allocation.allocation_percent ?? 0) }
        ]);
      }

      const remoteRows = (jobResult.data ?? []).map((row) => remoteJobToSalesJob(
        row,
        deliveryByJobId.get(String(row.id)) ?? "pending",
        allocationsFromRemoteRows(allocationsByJobId.get(String(row.id))?.map((allocation) => ({
          company_key: allocation.companyKey,
          allocation_percent: allocation.allocationPercent
        })) ?? []),
        quotationByJobId.get(String(row.id))
      ));

      setCrmPeople(peopleRows);
      saveLocalPeopleCrm(peopleRows);
      setRows(remoteRows);
      saveLocalSales(remoteRows);
      publishSales(remoteRows);
      setSyncStatus(`${isCatering ? "Catering" : "Sales"} jobs loaded from Supabase`);
    }

    void loadRemoteSales();

    return () => {
      active = false;
    };
  }, []);

  const peopleById = useMemo(() => {
    return new Map(crmPeople.map((person) => [person.remoteId ?? person.id, person]));
  }, [crmPeople]);
  const selectedPerson = peopleById.get(draft.clientId);
  const selectedProduct = productCatalog.find((product) => product.id === draft.productId);
  const currentStepIndex = jobFormSteps.findIndex((step) => step.key === formStep);

  const totals = useMemo(() => {
    const salesCollected = rows.reduce((sum, job) => sum + (job.depositPaid ? job.depositAmount : 0) + (job.balancePaid ? job.balanceAmount : 0), 0);
    const receivables = rows.reduce((sum, job) => sum + outstanding(job), 0);
    const unpaidJobs = rows.filter((job) => outstanding(job) > 0).length;

    return { salesCollected, receivables, unpaidJobs };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();

    if (!needle) return rows;

    return rows.filter((job) =>
      [job.jobRef, job.client, job.eventType, job.status, jobStatusLabel(job), job.notes]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [query, rows]);
  const activeEventRows = useMemo(() => eventRows.filter((row) => row.date === eventDate), [eventDate, eventRows]);
  const activeEventTotal = activeEventRows.reduce((sum, row) => sum + row.amount, 0);
  const activeAtlantisShare = activeEventRows.reduce((sum, row) => sum + atlantisEventShare(row), 0);
  const activeAtlasShare = activeEventRows.reduce((sum, row) => sum + atlasEventShare(row), 0);

  function publishSales(nextRows: SalesJob[]) {
    return publishSalesRouteSummaries(nextRows);
  }

  function persist(nextRows: SalesJob[], status: string) {
    setRows(nextRows);
    saveLocalSales(nextRows);
    publishSales(nextRows);
    setSyncStatus(status);
  }

  function saveEventSale() {
    const amount = numberValue(eventDraft.amount);
    const date = eventDraft.date || todayIso();

    if (amount <= 0) {
      setSyncStatus("Enter the Event Sales amount before saving.");
      return;
    }

    const nextEvent: EventSaleRow = {
      id: makeEventSalesId(),
      date,
      type: eventDraft.type,
      amount,
      customerSource: eventDraft.customerSource
    };
    const nextRows = [nextEvent, ...eventRows];

    setEventRows(nextRows);
    saveLocalEventSales(nextRows);
    setEventDate(date);
    setEventDraft((current) => ({ ...current, date, amount: "" }));
    setSyncStatus("Event Sales saved with Atlas / Atlantis split.");
  }

  async function deleteEventSale(row: EventSaleRow) {
    if (!(await confirmDestructiveAction({ itemName: `${row.customerSource} ${row.type} event sale ${money(row.amount)}` }))) return;

    const nextRows = eventRows.filter((eventRow) => eventRow.id !== row.id);

    setEventRows(nextRows);
    saveLocalEventSales(nextRows);
    setSyncStatus("Event Sales record deleted.");
  }

  function updateDraft(field: keyof SalesDraft, value: string | boolean) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function updateDraftPerson(clientId: string) {
    const person = peopleById.get(clientId);

    setDraft((current) => ({
      ...current,
      clientId,
      client: person?.name ?? current.client
    }));
    setCrmSearch(person ? personDisplayName(person) : "");
  }

  function updateDraftProduct(product: ProductCatalogItem) {
    const unitPrice = product.price;
    const quantity = numberValue(draft.quantity) || 1;

    setDraft((current) => ({
      ...current,
      productId: product.id,
      eventType: product.name,
      unitPrice: String(unitPrice),
      totalAmount: String(quantity * unitPrice)
    }));
    setProductSearch(productDisplayName(product));
  }

  function updateProductAmount(field: "quantity" | "unitPrice", value: string) {
    setDraft((current) => {
      const next = { ...current, [field]: value };
      const quantity = numberValue(next.quantity) || 0;
      const unitPrice = numberValue(next.unitPrice) || 0;
      return { ...next, totalAmount: String(quantity * unitPrice) };
    });
  }

  function canAdvanceFormStep(step: JobFormStep) {
    if (step === "crm") return Boolean(draft.clientId);
    if (step === "product") return Boolean(draft.eventType.trim() && draft.eventDate.trim());
    if (step === "quotation") return Boolean(draft.quotationRef.trim());
    return true;
  }

  function nextFormStep() {
    if (!canAdvanceFormStep(formStep)) {
      const label = isCatering ? "Catering" : "Sales";
      const message = formStep === "crm"
        ? "Select a person from People CRM before creating a catering job."
        : formStep === "product"
          ? "Complete the product and event details before preparing the quotation."
          : "Complete the quotation reference before payment and delivery.";

      setSyncStatus(`${label} job not saved. ${message}`);
      return;
    }

    setFormStep(jobFormSteps[Math.min(currentStepIndex + 1, jobFormSteps.length - 1)].key);
  }

  function previousFormStep() {
    setFormStep(jobFormSteps[Math.max(currentStepIndex - 1, 0)].key);
  }

  function openCreateJob() {
    const jobRef = nextJobRef(rows);
    setDraft({
      ...emptyDraft,
      jobRef,
      quotationRef: `${jobRef}-QUOTE`
    });
    setFormStep("crm");
    setCrmSearch("");
    setProductSearch("");
    setFormOpen(true);
  }

  function closeJobForm() {
    setFormOpen(false);
    setDraft(emptyDraft);
    setFormStep("crm");
    setCrmSearch("");
    setProductSearch("");
  }

  async function syncJob(job: SalesJob, nextRows: SalesJob[]) {
    const supabase = createBrowserSupabaseClient();
    const label = isCatering ? "Catering" : "Sales";
    const fail = (status: string) => {
      setSyncStatus(status);
      return { ok: false, job, rows: nextRows, status };
    };

    if (!supabase) {
      return fail(`${label} job not saved. Add Supabase env to sync.`);
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      return fail(`${label} job not saved. Sign in for Supabase sync.`);
    }

    if (!job.clientId || !isRemotePeopleCrmId(job.clientId)) {
      return fail(`${label} job not saved. Select a person from People CRM before creating a catering job.`);
    }

    const clientLookup = await supabase
      .from("clients")
      .select("id,name,company")
      .eq("id", job.clientId)
      .maybeSingle();

    if (clientLookup.error) {
      return fail(`${label} job not saved. Supabase clients lookup failed: ${clientLookup.error.message}`);
    }

    if (!clientLookup.data?.id) {
      return fail(`${label} job not saved. Create the person in People CRM first, then create the catering job.`);
    }

    const existingResult = job.remoteId
      ? await supabase
        .from("catering_jobs")
        .select("id,client_id,enquiry_id")
        .eq("id", job.remoteId)
        .maybeSingle()
      : await supabase
        .from("catering_jobs")
        .select("id,client_id,enquiry_id")
        .eq("job_ref", job.jobRef)
        .maybeSingle();
    const { data: existingRemoteJob, error: existingError } = existingResult;

    if (existingError) {
      return fail(`${label} job not saved. Supabase catering_jobs lookup failed: ${existingError.message}`);
    }

    const clientId = String(clientLookup.data.id);
    const clientName = String(clientLookup.data.name ?? job.client);

    let enquiryId = existingRemoteJob?.enquiry_id ? String(existingRemoteJob.enquiry_id) : null;

    if (enquiryId) {
      const { error } = await supabase
        .from("enquiries")
        .update({
          client_id: clientId,
          channel: "manual",
          message: job.notes,
          status: job.status
        })
        .eq("id", enquiryId);

      if (error) {
        return fail(`${label} job not saved. Supabase enquiries update failed: ${error.message}`);
      }
    } else {
      const { data: enquiry, error } = await supabase.from("enquiries").insert({
        client_id: clientId,
        channel: "manual",
        message: job.notes,
        status: job.status
      }).select().single();

      if (error || !enquiry?.id) {
        return fail(`${label} job not saved. Supabase enquiries insert failed: ${error?.message ?? "No enquiry row returned."}`);
      }

      enquiryId = enquiry?.id ? String(enquiry.id) : null;
    }

    const { data: remoteJob, error: jobError } = await supabase
      .from("catering_jobs")
      .upsert({
        job_ref: job.jobRef,
        enquiry_id: enquiryId,
        client_id: clientId,
        client_name: clientName,
        event_date: job.eventDate,
        event_type: job.eventType,
        total_amount: job.totalAmount,
        deposit_amount: job.depositAmount,
        deposit_paid_at: job.depositPaid ? new Date().toISOString().slice(0, 10) : null,
        balance_amount: job.balanceAmount,
        balance_paid_at: job.balancePaid ? new Date().toISOString().slice(0, 10) : null,
        status: job.status,
        notes: job.notes,
        source_system: "sales_pipeline"
      }, { onConflict: "job_ref" })
      .select()
      .single();

    if (jobError || !remoteJob) {
      return fail(`${label} job not saved. Supabase catering_jobs write failed: ${jobError?.message ?? "No catering job row returned."}`);
    }

    const allocationResult = await syncCompanyAllocationRows(remoteJob.id, job.companyAllocations);
    if (allocationResult?.level === "error") {
      return fail(`${label} job not saved. ${allocationResult.message}`);
    }

    const milestoneDelete = await supabase.from("payment_milestones").delete().eq("catering_job_id", remoteJob.id);

    if (milestoneDelete.error) {
      return fail(`${label} job not saved. Supabase payment_milestones delete failed: ${milestoneDelete.error.message}`);
    }

    const milestoneInsert = await supabase.from("payment_milestones").insert([
      {
        catering_job_id: remoteJob.id,
        milestone_type: "deposit",
        due_date: job.eventDate,
        amount: job.depositAmount,
        paid_at: job.depositPaid ? new Date().toISOString().slice(0, 10) : null,
        status: job.depositPaid ? "approved" : "pending"
      },
      {
        catering_job_id: remoteJob.id,
        milestone_type: "balance",
        due_date: job.eventDate,
        amount: job.balanceAmount,
        paid_at: job.balancePaid ? new Date().toISOString().slice(0, 10) : null,
        status: job.balancePaid ? "approved" : "pending"
      }
    ]);

    if (milestoneInsert.error) {
      return fail(`${label} job not saved. Supabase payment_milestones insert failed: ${milestoneInsert.error.message}`);
    }

    const quotationResult = await supabase.from("quotations").upsert({
      catering_job_id: remoteJob.id,
      quotation_ref: job.quotationRef || `${job.jobRef}-QUOTE`,
      status: job.quotationStatus,
      subtotal: job.totalAmount,
      discount: job.quotationDiscount,
      total: Math.max(job.totalAmount - job.quotationDiscount, 0),
      issued_at: job.quotationStatus === "approved" ? new Date().toISOString() : null
    }, { onConflict: "quotation_ref" });

    if (quotationResult.error) {
      return fail(`${label} job not saved. Supabase quotations write failed: ${quotationResult.error.message}`);
    }

    if (job.invoiceIssued || job.balancePaid || job.status === "invoiced") {
      const invoiceResult = await supabase.from("invoices").upsert({
        catering_job_id: remoteJob.id,
        invoice_ref: `${job.jobRef}-INV`,
        amount: job.totalAmount,
        status: job.balancePaid ? "approved" : "pending",
        issued_at: new Date().toISOString(),
        paid_at: job.balancePaid ? new Date().toISOString() : null
      }, { onConflict: "invoice_ref" });

      if (invoiceResult.error) {
        return fail(`${label} job not saved. Supabase invoices write failed: ${invoiceResult.error.message}`);
      }
    }

    const deliveryDelete = await supabase.from("delivery_tasks").delete().eq("catering_job_id", remoteJob.id);

    if (deliveryDelete.error) {
      return fail(`${label} job not saved. Supabase delivery_tasks delete failed: ${deliveryDelete.error.message}`);
    }

    const deliveryInsert = await supabase.from("delivery_tasks").insert({
      catering_job_id: remoteJob.id,
      provider: "self",
      scheduled_for: job.eventDate ? `${job.eventDate}T09:00:00.000Z` : null,
      status: job.deliveryStatus,
      notes: job.notes
    });

    if (deliveryInsert.error) {
      return fail(`${label} job not saved. Supabase delivery_tasks insert failed: ${deliveryInsert.error.message}`);
    }

    const syncedJob = { ...job, remoteId: remoteJob.id, clientId, client: clientName };
    const syncedRows = nextRows.map((row) => (row.id === job.id ? syncedJob : row));
    const routeResult = await syncSalesRouteSummaries(supabase, syncedRows, "sales_job_saved");

    const allocationWarning = allocationResult?.level === "warning" ? `. ${allocationResult.message}` : "";
    const status = routeResult.ok
      ? `${label} job saved to Supabase${allocationWarning}`
      : `${label} job saved to Supabase${allocationWarning}. Route summary pending: ${routeResult.status}`;
    setSyncStatus(status);
    return { ok: true, job: syncedJob, rows: syncedRows, status };
  }

  async function syncCompanyAllocationRows(ownerId: string, allocations: CompanyAllocation[]): Promise<AllocationSyncResult> {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) return { level: "warning", message: "Company split not synced because Supabase is not configured." };

    if (!validateCompanyAllocations(allocations)) {
      return { level: "error", message: "Company split must total 100%." };
    }

    const { data: companies, error: companyError } = await supabase.from("companies").select("*");
    if (companyError) {
      return {
        level: "warning",
        message: "Company split not synced. Apply supabase/schema.sql so atlas.companies and atlas.company_allocations are exposed to the API."
      };
    }

    const companyByKey = new Map((companies ?? []).map((company: Company) => [company.company_key, company.id]));
    const deleteResult = await supabase.from("company_allocations").delete().eq("owner_table", "catering_jobs").eq("owner_id", ownerId);
    if (deleteResult.error) {
      return {
        level: "warning",
        message: "Company split not synced. Apply supabase/schema.sql so atlas.company_allocations is exposed to the API."
      };
    }

    const rows = allocations.map((allocation) => ({
      owner_table: "catering_jobs",
      owner_id: ownerId,
      company_id: companyByKey.get(allocation.companyKey),
      allocation_percent: allocation.allocationPercent,
      updated_at: new Date().toISOString()
    }));

    if (rows.some((row) => !row.company_id)) {
      return { level: "warning", message: "Company split not synced because the company dimension is missing Atlas or Atlantis." };
    }

    const { error } = await supabase.from("company_allocations").insert(rows);
    return error?.message
      ? { level: "warning", message: "Company split not synced. Apply supabase/schema.sql so atlas.company_allocations is exposed to the API." }
      : null;
  }

  async function saveJob() {
    const totalAmount = numberValue(draft.totalAmount);
    const depositAmount = numberValue(draft.depositAmount);
    const balanceAmount = numberValue(draft.balanceAmount) || Math.max(totalAmount - depositAmount, 0);
    const quotationDiscount = numberValue(draft.quotationDiscount);
    const selectedPerson = peopleById.get(draft.clientId);
    const label = isCatering ? "Catering" : "Sales";

    if (!draft.clientId) {
      setSyncStatus(`${label} job not saved. Select a person from People CRM before creating a catering job.`);
      return;
    }

    if (quotationDiscount < 0 || quotationDiscount > totalAmount) {
      setSyncStatus(`${label} job not saved. Quotation discount must be between 0 and the total amount.`);
      return;
    }

    const job: SalesJob = {
      id: draft.id || makeSalesId(),
      jobRef: draft.jobRef.trim() || nextJobRef(rows),
      clientId: draft.clientId,
      client: (selectedPerson?.name ?? draft.client.trim()) || "Unnamed client",
      eventDate: draft.eventDate,
      eventType: draft.eventType.trim() || "Corporate",
      totalAmount,
      depositAmount,
      depositPaid: draft.depositPaid,
      balanceAmount,
      balancePaid: draft.balancePaid,
      status: draft.balancePaid ? "completed" : draft.status,
      invoiceIssued: draft.status === "invoiced" || draft.balancePaid,
      deliveryStatus: draft.deliveryStatus,
      quotationRef: draft.quotationRef.trim() || `${draft.jobRef.trim() || nextJobRef(rows)}-QUOTE`,
      quotationStatus: draft.quotationStatus,
      quotationDiscount,
      companyAllocations: allocationsFromMode(draft.companySplitMode, numberValue(draft.bakeryPercent), numberValue(draft.cafePercent)),
      notes: draft.notes,
      updatedAt: new Date().toISOString()
    };

    if (!validateCompanyAllocations(job.companyAllocations)) {
      setSyncStatus(`${label} job not saved. Company split must total 100%.`);
      return;
    }
    const nextRows = draft.id
      ? rows.map((row) => (row.id === draft.id ? job : row))
      : [job, ...rows];

    setSyncStatus(`Saving ${isCatering ? "catering" : "sales"} job to Supabase...`);
    const result = await syncJob(job, nextRows);

    if (!result.ok) {
      return;
    }

    persist(result.rows, result.status);
    setDraft(emptyDraft);
    setFormStep("crm");
    setCrmSearch("");
    setProductSearch("");
    setFormOpen(false);
  }

  function editJob(job: SalesJob) {
    setDraft(jobToDraft(job));
    setFormStep("crm");
    const person = job.clientId ? peopleById.get(job.clientId) : undefined;
    setCrmSearch(person ? personDisplayName(person) : job.client);
    const product = productCatalog.find((item) => item.name === job.eventType);
    setProductSearch(product ? productDisplayName(product) : job.eventType);
    setFormOpen(true);
  }

  async function markDeposit(job: SalesJob) {
    const nextJob = { ...job, depositPaid: true, status: job.status === "enquiry" ? "confirmed" as const : job.status, updatedAt: new Date().toISOString() };
    const nextRows = rows.map((row) => (row.id === job.id ? nextJob : row));
    setSyncStatus("Saving deposit to Supabase...");
    const result = await syncJob(nextJob, nextRows);
    if (result.ok) persist(result.rows, result.status);
  }

  async function markBalance(job: SalesJob) {
    const nextJob = { ...job, balancePaid: true, status: "completed" as const, invoiceIssued: true, updatedAt: new Date().toISOString() };
    const nextRows = rows.map((row) => (row.id === job.id ? nextJob : row));
    setSyncStatus("Saving balance to Supabase...");
    const result = await syncJob(nextJob, nextRows);
    if (result.ok) persist(result.rows, result.status);
  }

  async function issueInvoice(job: SalesJob) {
    const nextJob = { ...job, invoiceIssued: true, status: "invoiced" as const, updatedAt: new Date().toISOString() };
    const nextRows = rows.map((row) => (row.id === job.id ? nextJob : row));
    setSyncStatus("Saving invoice to Supabase...");
    const result = await syncJob(nextJob, nextRows);
    if (result.ok) persist(result.rows, result.status);
  }

  function downloadJobQuotation(job: SalesJob) {
    downloadQuotationPdf({
      businessName: "Atlas Maison",
      clientName: job.client,
      jobRef: job.jobRef,
      quotationRef: job.quotationRef || `${job.jobRef}-QUOTE`,
      eventDate: job.eventDate,
      eventType: job.eventType,
      subtotal: job.totalAmount,
      discount: job.quotationDiscount,
      depositAmount: job.depositAmount,
      balanceAmount: job.balanceAmount,
      status: job.quotationStatus,
      companyAllocation: allocationLabel(job.companyAllocations ?? defaultCompanyAllocations),
      notes: job.notes
    });
    setSyncStatus(`Quotation PDF downloaded for ${job.quotationRef || job.jobRef}`);
  }

  async function syncDeleteJob(job: SalesJob, nextRows: SalesJob[]) {
    const supabase = createBrowserSupabaseClient();
    const label = isCatering ? "Catering" : "Sales";
    const fail = (status: string) => {
      setSyncStatus(status);
      return { ok: false, status };
    };

    if (!supabase) {
      return fail(`${label} job not deleted. Add Supabase env to sync delete.`);
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      return fail(`${label} job not deleted. Sign in for Supabase delete.`);
    }

    let remoteJobId = job.remoteId;

    if (!remoteJobId) {
      const { data: remoteJob, error } = await supabase
        .from("catering_jobs")
        .select("id")
        .eq("job_ref", job.jobRef)
        .maybeSingle();

      if (error) {
        return fail(`${label} job not deleted. Supabase catering_jobs lookup failed: ${error.message}`);
      }

      remoteJobId = remoteJob?.id ? String(remoteJob.id) : undefined;
    }

    if (!remoteJobId) {
      return fail(`${label} job not deleted. Supabase catering job was not found.`);
    }

    for (const table of ["delivery_tasks", "invoices", "payment_milestones", "quotations"] as const) {
      const { error } = await supabase.from(table).delete().eq("catering_job_id", remoteJobId);
      if (error) {
        return fail(`${label} job not deleted. Supabase ${table} delete failed: ${error.message}`);
      }
    }

    const allocationDelete = await supabase.from("company_allocations").delete().eq("owner_table", "catering_jobs").eq("owner_id", remoteJobId);
    if (allocationDelete.error) {
      return fail(`${label} job not deleted. Supabase company_allocations delete failed: ${allocationDelete.error.message}`);
    }

    const jobDelete = await supabase.from("catering_jobs").delete().eq("id", remoteJobId);

    if (jobDelete.error) {
      return fail(`${label} job not deleted. Supabase catering job delete failed: ${jobDelete.error.message}`);
    }

    const routeResult = await syncSalesRouteSummaries(supabase, nextRows, "sales_job_deleted");
    const status = routeResult.ok ? `${label} job deleted from Supabase` : `${label} job deleted from Supabase. Route summary pending: ${routeResult.status}`;
    setSyncStatus(status);
    return { ok: true, status };
  }

  async function deleteJob(job: SalesJob) {
    if (!(await confirmDestructiveAction({ itemName: `${isCatering ? "catering" : "sales"} job ${job.jobRef}` }))) return;

    const nextRows = rows.filter((row) => row.id !== job.id);
    setSyncStatus(`Deleting ${isCatering ? "catering" : "sales"} job from Supabase...`);
    const result = await syncDeleteJob(job, nextRows);
    if (result.ok) persist(nextRows, result.status);
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid={testId}>
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription>
              {description}
            </CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 md:grid-cols-4">
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Sales Collected</p>
            <p className="text-3xl font-semibold">{money(totals.salesCollected)}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Receivables</p>
            <p className="text-3xl font-semibold text-amber-700">{money(totals.receivables)}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Catering Jobs</p>
            <p className="text-3xl font-semibold">{rows.length}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Unpaid Jobs</p>
            <p className="text-3xl font-semibold text-amber-700">{totals.unpaidJobs}</p>
          </div>
        </section>

        {isCatering ? (
          <section className="grid gap-4 rounded-2xl border bg-background p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <h3 className="font-semibold">Event Sales</h3>
                <p className="text-sm text-muted-foreground">Record Catering, Gift Box or Full Moon sales and let the system split Atlas / Atlantis.</p>
              </div>
              <Input
                aria-label="Event sales view date"
                className="max-w-[180px]"
                onChange={(event) => {
                  setEventDate(event.target.value);
                  setEventDraft((current) => ({ ...current, date: event.target.value }));
                }}
                type="date"
                value={eventDate}
              />
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-2xl border bg-muted/20 p-4">
                <p className="text-sm text-muted-foreground">Event Sales Total</p>
                <p className="mt-1 text-2xl font-semibold">{money(activeEventTotal)}</p>
                <p className="mt-1 text-xs text-muted-foreground">{activeEventRows.length} records on selected date</p>
              </div>
              <div className="rounded-2xl border bg-muted/20 p-4">
                <p className="text-sm text-muted-foreground">Atlantis Share</p>
                <p className="mt-1 text-2xl font-semibold">{money(activeAtlantisShare)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Atlantis source is 100%; Atlas source splits 50%.</p>
              </div>
              <div className="rounded-2xl border bg-muted/20 p-4">
                <p className="text-sm text-muted-foreground">Atlas Share</p>
                <p className="mt-1 text-2xl font-semibold">{money(activeAtlasShare)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Atlas source contributes 50% to Atlas.</p>
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
              <div className="grid gap-3 rounded-2xl border bg-muted/20 p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    aria-label="Event sales date"
                    onChange={(event) => setEventDraft((current) => ({ ...current, date: event.target.value }))}
                    type="date"
                    value={eventDraft.date}
                  />
                  <NativeSelect label="Event type" onChange={(value) => setEventDraft((current) => ({ ...current, type: value as EventSalesType }))} value={eventDraft.type}>
                    {eventSalesTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                  </NativeSelect>
                  <Input
                    aria-label="Event sales amount"
                    inputMode="decimal"
                    onChange={(event) => setEventDraft((current) => ({ ...current, amount: event.target.value }))}
                    placeholder="Event amount"
                    value={eventDraft.amount}
                  />
                  <NativeSelect label="Customer source" onChange={(value) => setEventDraft((current) => ({ ...current, customerSource: value as EventCustomerSource }))} value={eventDraft.customerSource}>
                    {eventCustomerSources.map((source) => <option key={source} value={source}>{source}</option>)}
                  </NativeSelect>
                </div>
                <div className="flex flex-col gap-3 rounded-2xl border bg-background p-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-muted-foreground">
                    {eventDraft.customerSource === "Atlas"
                      ? "Atlas source: 50% Atlas / 50% Atlantis"
                      : "Atlantis source: 100% Atlantis"}
                  </p>
                  <Button onClick={saveEventSale} type="button">Save event</Button>
                </div>
              </div>

              <div className="grid gap-2">
                {activeEventRows.length ? activeEventRows.map((row) => (
                  <div className="grid gap-3 rounded-2xl border bg-muted/20 p-3 text-sm md:grid-cols-[1fr_110px_110px_110px_auto] md:items-center" key={row.id}>
                    <div>
                      <p className="font-medium">{row.type}</p>
                      <p className="text-muted-foreground">Customer source: {row.customerSource}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Amount</p>
                      <p className="font-semibold">{money(row.amount)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Atlantis</p>
                      <p className="font-semibold">{money(atlantisEventShare(row))}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Atlas</p>
                      <p className="font-semibold">{money(atlasEventShare(row))}</p>
                    </div>
                    <Button aria-label={`Delete ${row.type} event sale`} className="text-destructive" onClick={() => void deleteEventSale(row)} size="sm" type="button" variant="outline">
                      <RiDeleteBinLine className="size-4" />
                    </Button>
                  </div>
                )) : (
                  <div className="rounded-2xl border border-dashed bg-muted/20 p-4 text-sm text-muted-foreground">
                    No Event Sales saved for this date yet.
                  </div>
                )}
              </div>
            </div>
          </section>
        ) : null}

        <FormDialog
          badge={draft.id ? "Edit pipeline job" : "Create pipeline job"}
          closeLabel="Close job form"
          description="Select a CRM person, prepare the quotation, then capture deposit, balance and delivery notes."
          onClose={closeJobForm}
          open={formOpen}
          title={draft.id ? "Edit job" : "Create job"}
        >
              <section className="grid gap-4 rounded-2xl border bg-muted/20 p-4">
                <div className="grid gap-2 sm:grid-cols-4">
                  {jobFormSteps.map((step, index) => (
                    <button
                      className={`min-h-10 rounded-xl border px-3 text-left text-sm font-medium transition ${formStep === step.key ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}
                      key={step.key}
                      onClick={() => {
                        if (index <= currentStepIndex || canAdvanceFormStep(formStep)) {
                          setFormStep(step.key);
                        }
                      }}
                      type="button"
                    >
                      <span className="block text-xs opacity-75">Step {index + 1}</span>
                      <span>{step.label}</span>
                    </button>
                  ))}
                </div>

                {formStep === "crm" ? (
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
                    <CrmPersonPicker
                      onSearch={setCrmSearch}
                      onSelect={updateDraftPerson}
                      people={crmPeople}
                      search={crmSearch}
                      selectedPerson={selectedPerson}
                    />
                    <div className="rounded-2xl border bg-background p-3 text-sm md:col-span-2 xl:col-span-3">
                      <p className="font-medium">Selected CRM person</p>
                      <p className="mt-1 text-muted-foreground">{selectedPerson ? personDisplayName(selectedPerson) : "No person selected"}</p>
                      {selectedPerson ? (
                        <p className="mt-1 text-xs text-muted-foreground">{selectedPerson.phone || "No phone"} - {selectedPerson.email || "No email"}</p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {formStep === "product" ? (
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                    <ProductCatalogPicker
                      onSearch={setProductSearch}
                      onSelect={updateDraftProduct}
                      products={productCatalog}
                      search={productSearch}
                      selectedProduct={selectedProduct}
                    />
                    <div className="rounded-2xl border bg-background p-3 text-sm">
                      <p className="font-medium">Selected product</p>
                      <p className="mt-1 text-muted-foreground">{selectedProduct ? productDisplayName(selectedProduct) : draft.eventType || "No product selected"}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{selectedProduct ? `${selectedProduct.category} - RM ${selectedProduct.price}` : "Search from Product Catalog"}</p>
                    </div>
                    <Input aria-label="Job reference" onChange={(event) => updateDraft("jobRef", event.target.value)} placeholder="Job ref" value={draft.jobRef} />
                    <Input aria-label="Product quantity" onChange={(event) => updateProductAmount("quantity", event.target.value)} placeholder="Quantity" value={draft.quantity} />
                    <Input aria-label="Product unit price" onChange={(event) => updateProductAmount("unitPrice", event.target.value)} placeholder="Unit price" value={draft.unitPrice} />
                    <Input aria-label="Event date" onChange={(event) => updateDraft("eventDate", event.target.value)} placeholder="YYYY-MM-DD" value={draft.eventDate} />
                    <Input aria-label="Event type" onChange={(event) => updateDraft("eventType", event.target.value)} placeholder="Product / event" value={draft.eventType} />
                    <NativeSelect label="Pipeline status" onChange={(value) => updateDraft("status", value as PipelineStatus)} value={draft.status}>
                      {statusOptions.map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}
                    </NativeSelect>
                  </div>
                ) : null}

                {formStep === "quotation" ? (
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                    <Input aria-label="Total amount" onChange={(event) => updateDraft("totalAmount", event.target.value)} placeholder="Total" value={draft.totalAmount} />
                    <Input aria-label="Quotation reference" onChange={(event) => updateDraft("quotationRef", event.target.value)} placeholder="Quotation ref" value={draft.quotationRef} />
                    <Input aria-label="Quotation discount" onChange={(event) => updateDraft("quotationDiscount", event.target.value)} placeholder="Discount" value={draft.quotationDiscount} />
                    <NativeSelect label="Quotation status" onChange={(value) => updateDraft("quotationStatus", value as ApprovalStatus)} value={draft.quotationStatus}>
                      {quotationStatusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
                    </NativeSelect>
                    <div className="rounded-2xl border bg-background p-3 text-sm">
                      <p className="text-muted-foreground">Quotation total</p>
                      <p className="text-lg font-semibold">{money(Math.max(numberValue(draft.totalAmount) - numberValue(draft.quotationDiscount), 0))}</p>
                    </div>
                  </div>
                ) : null}

                {formStep === "fulfillment" ? (
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
                    <Input aria-label="Deposit amount" onChange={(event) => updateDraft("depositAmount", event.target.value)} placeholder="Deposit" value={draft.depositAmount} />
                    <Input aria-label="Balance amount" onChange={(event) => updateDraft("balanceAmount", event.target.value)} placeholder="Balance" value={draft.balanceAmount} />
                    <NativeSelect label="Delivery status" onChange={(value) => updateDraft("deliveryStatus", value)} value={draft.deliveryStatus}>
                      <option>pending</option>
                      <option>scheduled</option>
                      <option>delivered</option>
                    </NativeSelect>
                    <NativeSelect
                      label="Company split"
                      onChange={(value) => {
                        const mode = value as CompanySplitMode;
                        setDraft((current) => ({
                          ...current,
                          companySplitMode: mode,
                          bakeryPercent: mode === "bakery" ? "100" : mode === "cafe" ? "0" : current.bakeryPercent,
                          cafePercent: mode === "cafe" ? "100" : mode === "bakery" ? "0" : current.cafePercent
                        }));
                      }}
                      value={draft.companySplitMode}
                    >
                      <option value="bakery">Atlas 100%</option>
                      <option value="cafe">Atlantis 100%</option>
                      <option value="custom">Custom split</option>
                    </NativeSelect>
                    {draft.companySplitMode === "custom" ? (
                      <>
                        <Input
                          aria-label="Atlas catering allocation percent"
                          inputMode="decimal"
                          onChange={(event) => updateDraft("bakeryPercent", event.target.value)}
                          placeholder="Atlas %"
                          value={draft.bakeryPercent}
                        />
                        <Input
                          aria-label="Atlantis catering allocation percent"
                          inputMode="decimal"
                          onChange={(event) => updateDraft("cafePercent", event.target.value)}
                          placeholder="Atlantis %"
                          value={draft.cafePercent}
                        />
                      </>
                    ) : null}
                    <label className="flex min-h-9 items-center gap-2 rounded-4xl border border-input bg-input/30 px-3 text-sm font-medium">
                      <input checked={draft.depositPaid} onChange={(event) => updateDraft("depositPaid", event.target.checked)} type="checkbox" />
                      Deposit paid
                    </label>
                    <label className="flex min-h-9 items-center gap-2 rounded-4xl border border-input bg-input/30 px-3 text-sm font-medium">
                      <input checked={draft.balancePaid} onChange={(event) => updateDraft("balancePaid", event.target.checked)} type="checkbox" />
                      Balance paid
                    </label>
                    <Textarea
                      aria-label="Sales notes"
                      className="min-h-12 xl:col-span-6"
                      onChange={(event) => updateDraft("notes", event.target.value)}
                      placeholder="Enquiry notes, production request, delivery details"
                      value={draft.notes}
                    />
                  </div>
                ) : null}

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm text-muted-foreground">
                    {formStep === "crm" ? "CRM must be selected before the job is created." : null}
                    {formStep === "product" ? "Product and event details become the catering job record." : null}
                    {formStep === "quotation" ? "Quotation values write to the quotations table." : null}
                    {formStep === "fulfillment" ? "Payment, delivery and company split finish the job setup." : null}
                  </div>
                  <div className="flex gap-2">
                    {currentStepIndex > 0 ? <Button onClick={previousFormStep} type="button" variant="outline">Back</Button> : null}
                    {currentStepIndex < jobFormSteps.length - 1 ? (
                      <Button onClick={nextFormStep} type="button">Next</Button>
                    ) : (
                      <Button className="gap-2" onClick={() => void saveJob()} type="button">
                        {draft.id ? <RiSave3Line className="size-4" /> : <RiAddLine className="size-4" />}
                        {draft.id ? "Save job" : "Create job + quotation"}
                      </Button>
                    )}
                    <Button onClick={closeJobForm} type="button" variant="outline">Cancel</Button>
                  </div>
                </div>
              </section>
        </FormDialog>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold">Pipeline list</h3>
            <p className="text-sm text-muted-foreground">Each job can be edited, paid, invoiced or removed.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button className="gap-2" onClick={openCreateJob} type="button">
              <RiAddLine className="size-4" />
              Create job
            </Button>
            <Input
              aria-label="Search sales"
              className="h-9 sm:w-72"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search sales"
              value={query}
            />
          </div>
        </div>

        <div className="grid gap-3 md:hidden">
          {filteredRows.map((job) => (
            <div className="rounded-2xl border bg-background p-4" key={`mobile-${job.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{job.client}</div>
                  <p className="text-xs text-muted-foreground">{job.jobRef} - {job.eventDate}</p>
                </div>
                <Badge className={statusClass(job)} variant="secondary">{jobStatusLabel(job)}</Badge>
              </div>
              <div className="mt-3 grid gap-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Total</span><span>{money(job.totalAmount)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Outstanding</span><span>{money(outstanding(job))}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Event</span><span>{job.eventType}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Quote</span><span>{job.quotationStatus}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Company</span><span>{allocationLabel(job.companyAllocations ?? defaultCompanyAllocations)}</span></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => editJob(job)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                <Button onClick={() => downloadJobQuotation(job)} size="sm" type="button" variant="outline"><RiDownloadLine className="size-4" /> Quote PDF</Button>
                <Button onClick={() => void markDeposit(job)} size="sm" type="button" variant="outline"><RiBankCardLine className="size-4" /> Deposit</Button>
                <Button onClick={() => void markBalance(job)} size="sm" type="button" variant="outline"><RiBankCardLine className="size-4" /> Balance</Button>
                <Button onClick={() => void issueInvoice(job)} size="sm" type="button" variant="outline"><RiFileList3Line className="size-4" /> Invoice</Button>
                <Button className="text-destructive" onClick={() => void deleteJob(job)} size="sm" type="button" variant="outline"><RiDeleteBinLine className="size-4" /> Delete</Button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden rounded-2xl border bg-background md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Job</TableHead>
                <TableHead>Total</TableHead>
                <TableHead>Deposit</TableHead>
                <TableHead>Balance</TableHead>
                <TableHead>Quotation</TableHead>
                <TableHead>Company</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-[184px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((job) => (
                <TableRow key={job.id}>
                  <TableCell className="whitespace-normal">
                    <Link className="font-medium hover:underline" href={`/catering/${job.jobRef}`}>{job.client}</Link>
                    <p className="text-xs text-muted-foreground">{job.jobRef} - {job.eventType} - {job.eventDate}</p>
                  </TableCell>
                  <TableCell>{money(job.totalAmount)}</TableCell>
                  <TableCell>{job.depositPaid ? "Paid" : money(job.depositAmount)}</TableCell>
                  <TableCell>{job.balancePaid ? "Paid" : money(job.balanceAmount)}</TableCell>
                  <TableCell>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-medium">{job.quotationRef}</span>
                        <p className="text-xs text-muted-foreground">{job.quotationStatus} - discount {money(job.quotationDiscount)}</p>
                      </div>
                      <Button
                        aria-label={`Download quotation PDF for ${job.jobRef}`}
                        className="size-8"
                        onClick={() => downloadJobQuotation(job)}
                        size="icon"
                        title="Download quotation PDF"
                        type="button"
                        variant="outline"
                      >
                        <RiDownloadLine className="size-4" />
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell>{allocationLabel(job.companyAllocations ?? defaultCompanyAllocations)}</TableCell>
                  <TableCell><Badge className={statusClass(job)} variant="secondary">{jobStatusLabel(job)}</Badge></TableCell>
                  <TableCell className="w-[184px]">
                    <div className="flex justify-end gap-1.5">
                      <Button aria-label={`Edit ${job.jobRef}`} onClick={() => editJob(job)} size="icon-sm" title="Edit job" type="button" variant="outline">
                        <RiEditLine className="size-4" />
                      </Button>
                      <Button aria-label={`Mark deposit paid for ${job.jobRef}`} onClick={() => void markDeposit(job)} size="icon-sm" title="Mark deposit paid" type="button" variant="outline">
                        <RiBankCardLine className="size-4" />
                      </Button>
                      <Button aria-label={`Mark balance paid for ${job.jobRef}`} onClick={() => void markBalance(job)} size="icon-sm" title="Mark balance paid" type="button" variant="outline">
                        <RiBankCardLine className="size-4" />
                      </Button>
                      <Button aria-label={`Issue invoice for ${job.jobRef}`} onClick={() => void issueInvoice(job)} size="icon-sm" title="Issue invoice" type="button" variant="outline">
                        <RiFileList3Line className="size-4" />
                      </Button>
                      <Button aria-label={`Delete ${job.jobRef}`} className="text-destructive" onClick={() => void deleteJob(job)} size="icon-sm" title="Delete job" type="button" variant="outline">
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
