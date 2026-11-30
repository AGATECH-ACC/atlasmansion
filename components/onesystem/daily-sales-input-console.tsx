"use client";

import { RecordActions, RecordDetails } from "@/components/ui/record-actions";
import { useIsMobile } from "@/hooks/use-mobile";
import { buildSalesTrend, type SalesTrendInterval } from "@/lib/onesystem/sales-trend";

import { parseFeedMeDailyWorkbook, type FeedMeDailyReport } from "@/lib/onesystem/feedme-daily-report";

import { useEffect, useMemo, useState } from "react";
import {
  RiAlertLine,
  RiCheckboxCircleLine,
  RiDeleteBinLine,
  RiEyeLine,
  RiFileList3Line,
  RiShieldCheckLine,
  RiUploadCloud2Line
} from "@remixicon/react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import { FormDialog } from "@/components/onesystem/form-dialog";
import { MetricCard } from "@/components/onesystem/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig
} from "@/components/ui/chart";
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
  deleteSupabaseErpRecord,
  type EditableErpRecord,
  getSupabaseSession,
  logSupabaseErpRecordAction,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import {
  type ProductCatalogItem
} from "@/lib/onesystem/product-catalog";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";
import type {
  ApprovalStatus,
  FeedMeDailySale,
  FeedMeSalesReport,
  Json,
  FeedMeProductSalesLine,
  ImportBatch,
  ImportedFile,
  Product,
  ProductCategory
} from "@/lib/db/types";
import { checkFeedMeReportPair } from "@/lib/onesystem/feedme-report-pair";
import { parseFeedMeProductSalesWorkbook, type ProductSalesLine, type ProductSalesReportSummary } from "@/lib/onesystem/feedme-product-report";

type DailySalesRow = {
  id: string;
  remoteId?: string;
  date: string;
  outletName: string;
  outletId?: string;
  totalSales: number;
  cash: number;
  card: number;
  tng: number;
  duitnow: number;
  other: number;
  status: ApprovalStatus;
  sourceSystem: string;
  sourceRowId: string | null;
  importBatchId: string | null;
  reports: FeedMeSalesReport[];
  paymentVerified: boolean;
};

type SimpleImportBatch = {
  id: string;
  batchRef: string;
  fileName: string;
  totalRows: number;
  acceptedRows: number;
  rejectedRows: number;
  createdAt: string;
  message?: string;
};

type StoredProductSalesLine = ProductSalesLine & {
  id: string;
  batchId: string;
  batchRef: string;
  businessDate: string;
  merchant: string;
  fileName: string;
  createdAt: string;
};

const SALES_ROUTE = "/sales";
const SALES_SOURCE_TABLES = ["feedme_daily_sales", "feedme_product_sales_lines", "outlets", "imported_files", "import_batches", "import_rows", "validation_errors"];
const ATLANTIS_OUTLET_NAME = "Atlantis";
const monthlySalesChartConfig = {
  sales: {
    label: "Daily sales",
    color: "var(--primary)"
  }
} satisfies ChartConfig;

function money(value: number) {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    maximumFractionDigits: 0
  }).format(value);
}

function paymentTotal(row: Pick<DailySalesRow, "cash" | "card" | "tng" | "duitnow" | "other">) {
  return row.cash + row.card + row.tng + row.duitnow + row.other;
}

function displayMoney(value: number) {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function latestDate(rows: DailySalesRow[]) {
  return rows.map((row) => row.date).sort((a, b) => b.localeCompare(a))[0] ?? "";
}

function monthLabel(month: string) {
  const [year, monthNumber] = month.split("-");
  const date = new Date(Number(year), Number(monthNumber) - 1, 1);

  return new Intl.DateTimeFormat("en-MY", { month: "long", year: "numeric" }).format(date);
}

function salesSummaryRecord(rows: DailySalesRow[]): EditableErpRecord {
  const latest = latestDate(rows);
  const latestRows = rows.filter((row) => row.date === latest);
  const totalRevenue = rows.reduce((sum, row) => sum + row.totalSales, 0);

  return {
    id: "FEEDME-DAILY-SALES",
    title: "Daily Sales Input",
    subtitle: latest ? `${latestRows.length} FeedMe records on ${latest}` : "No FeedMe daily records",
    status: rows.some((row) => row.status === "pending") ? "Pending review" : "Synced",
    owner: "Finance",
    nextAction: "Import FeedMe email report",
    editableBy: "Import workflow",
    lockState: "FeedMe upload required",
    amount: money(totalRevenue),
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

function rowFromRemoteSale(row: FeedMeDailySale, reports: FeedMeSalesReport[] = []): DailySalesRow {
  return {
    id: row.id,
    remoteId: row.id,
    outletId: row.outlet_id,
    date: row.date,
    outletName: ATLANTIS_OUTLET_NAME,
    totalSales: Number(row.total_sales ?? 0),
    cash: Number(row.cash ?? 0),
    card: Number(row.card ?? 0),
    tng: Number(row.tng ?? 0),
    duitnow: Number(row.duitnow ?? 0),
    other: Number(row.other ?? 0),
    status: row.status,
    sourceSystem: row.source_system ?? "FeedMe",
    sourceRowId: row.source_row_id,
    reports,
    paymentVerified: reports.some(report => report.report_kind === "daily"),
    importBatchId: row.generic_import_batch_id
  };
}

function productFromRemote(product: Product, categoryById: Map<string, string>): ProductCatalogItem {
  const category = product.category_id ? categoryById.get(product.category_id) ?? "Uncategorised" : "Uncategorised";
  const categoryPrefix = `${category}-`;
  const orderCode = product.sku?.startsWith(categoryPrefix) ? product.sku.slice(categoryPrefix.length) : product.sku;

  return {
    id: product.id,
    remoteId: product.id,
    orderCode,
    name: product.name,
    category,
    price: Number(product.default_price ?? 0),
    orderFrom: "ALL",
    grabOrderFrom: "NONE",
    imageUrl: product.image_url,
    imageFileName: product.image_url ? `${product.name} image` : null,
    variants: [],
    active: product.active
  };
}

export function DailySalesInputConsole() {
  const isMobile = useIsMobile();
  const [rows, setRows] = useState<DailySalesRow[]>([]);
  const [query, setQuery] = useState("");
  const [outletFilter, setOutletFilter] = useState("All");
  const [periodFilter, setPeriodFilter] = useState("All");
  const [trendInterval, setTrendInterval] = useState<SalesTrendInterval>("day");
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [uploadComplete, setUploadComplete] = useState<SimpleImportBatch | null>(null);
  const [dailyReport, setDailyReport] = useState<FeedMeDailyReport | null>(null);
  const [fileChecksums, setFileChecksums] = useState({ product: "", daily: "" });
  const [reportErrors, setReportErrors] = useState({ product: "", daily: "" });
  const [importBusy, setImportBusy] = useState(false);
  const [productSalesSummary, setProductSalesSummary] = useState<ProductSalesReportSummary | null>(null);
  const [productCatalog, setProductCatalog] = useState<ProductCatalogItem[]>([]);
  const [fileNames, setFileNames] = useState({ product: "", daily: "" });
  const [fileInputKey, setFileInputKey] = useState(0);
  const [importStatus, setImportStatus] = useState("Select both reports for the same business day.");
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Loading daily sales" : "Live data connection required");
  const [selectedDailyRow, setSelectedDailyRow] = useState<DailySalesRow | null>(null);
  const [selectedImportBatch, setSelectedImportBatch] = useState<SimpleImportBatch | null>(null);
  const [detailsStatus, setDetailsStatus] = useState("");
  const [selectedProductLines, setSelectedProductLines] = useState<StoredProductSalesLine[]>([]);

  function persistDailyRows(nextRows: DailySalesRow[]) {
    setRows(nextRows);
  }

  async function loadSalesRows() {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setRows([]);
      setProductCatalog([]);
      setSyncStatus("Live data connection required. No local sales fallback is enabled.");
      return;
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setRows([]);
      setProductCatalog([]);
      setSyncStatus("Sign in to load daily sales.");
      return;
    }

    // Fetch every page: the API defaults to a finite response window.
    async function allSales() {
      const all: FeedMeDailySale[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase!.from("feedme_daily_sales").select("*").order("date", { ascending: false }).order("id").range(offset, offset + 499);
        if (error) throw error;
        all.push(...(data ?? []));
        if ((data?.length ?? 0) < 500) return all;
      }
    }
    async function allReports() {
      const all: FeedMeSalesReport[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase!.from("feedme_sales_reports").select("*").order("id").range(offset, offset + 499);
        if (error) throw error;
        all.push(...(data ?? []));
        if ((data?.length ?? 0) < 500) return all;
      }
    }
    let sales: FeedMeDailySale[], reports: FeedMeSalesReport[];
    try { [sales, reports] = await Promise.all([allSales(), allReports()]); }
    catch (error) { setSyncStatus(`Sales could not be loaded: ${(error as Error).message}`); return; }
    const [productResult, categoryResult] = await Promise.all([
      supabase.from("products").select("*").order("name", { ascending: true }),
      supabase.from("product_categories").select("*")
    ]);
    if (productResult.error || categoryResult.error) {
      setSyncStatus(`Catalog could not be loaded: ${productResult.error?.message ?? categoryResult.error?.message}`);
      return;
    }
    const remoteRows = sales.map(row => rowFromRemoteSale(row, reports.filter(report => report.feedme_daily_sale_id === row.id)));
    const categoryById = new Map((categoryResult.data ?? []).map((category: ProductCategory) => [category.id, category.name]));
    const remoteProducts = (productResult.data ?? []).map((product: Product) => productFromRemote(product, categoryById));

    setRows(remoteRows);
    setProductCatalog(remoteProducts);
    setSyncStatus(`Live data: ${remoteRows.length} daily sales record${remoteRows.length === 1 ? "" : "s"}.`);
  }

  useEffect(() => {
    void loadSalesRows();
  }, []);

  const productRowsMatched = productSalesSummary
    ? productSalesSummary.productRows.length - productSalesSummary.unmatchedProducts.length
    : 0;
  const pairError = checkFeedMeReportPair(productSalesSummary, dailyReport);
  const existingDay = productSalesSummary ? rows.find(row => row.date === productSalesSummary.businessDate && row.outletName === ATLANTIS_OUTLET_NAME) : undefined;
  const alreadyComplete = existingDay?.reports.some(report => report.report_kind === "product") && existingDay?.reports.some(report => report.report_kind === "daily");
  const existingTotalMismatch = existingDay && productSalesSummary && Math.round(existingDay.totalSales * 100) !== Math.round(productSalesSummary.totalSales * 100);
  const importChecks = productSalesSummary || dailyReport ? [{
    date: productSalesSummary?.businessDate ?? dailyReport?.start ?? "",
    blocked: Boolean(pairError || alreadyComplete || existingTotalMismatch),
    message: pairError ?? (alreadyComplete ? "Both reports are already saved for this date. No duplicate record will be created."
      : existingTotalMismatch ? "The existing daily total differs from the uploaded reports. Reconcile before uploading."
      : existingDay ? "Complete the existing day with both reports. Sales total and approval stay unchanged."
      : "Both reports match. Ready to create one daily sales record.")
  }] : [];
  const canStageImport = !importBusy && Boolean(fileChecksums.product && fileChecksums.daily) && !pairError && !alreadyComplete && !existingTotalMismatch;

  function resetImportDialogState() {
    setDailyReport(null);
    setFileChecksums({ product: "", daily: "" });
    setFileNames({ product: "", daily: "" });
    setReportErrors({ product: "", daily: "" });
    setUploadComplete(null);
    setProductSalesSummary(null);
    setImportStatus("Select both reports for the same business day.");
    setFileInputKey(current => current + 1);
  }

  function openImportDialog() {
    resetImportDialogState();
    setImportDialogOpen(true);
  }

  function closeImportDialog() {
    if (importBusy) return;
    resetImportDialogState();
    setImportDialogOpen(false);
  }

  function closeDailyRowDetails() {
    setDetailsStatus("");
    setSelectedDailyRow(null);
    setSelectedImportBatch(null);
    setSelectedProductLines([]);
  }

  async function openDailyRowDetails(row: DailySalesRow) {
    setDetailsStatus("Loading product details…");
    setSelectedDailyRow(row);
    setSelectedImportBatch(null);
    setSelectedProductLines([]);

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session || !row.remoteId) {
      setDetailsStatus("Live row details require an authenticated record.");
      return;
    }

    const { data: lineRows, error: lineError } = await supabase
      .from("feedme_product_sales_lines")
      .select("*")
      .eq("feedme_daily_sale_id", row.remoteId)
      .order("source_row_number", { ascending: true });

    if (lineError) {
      setDetailsStatus(`Product lines not loaded: ${lineError.message}`);
      return;
    }

    let batch: ImportBatch | null = null;
    let importedFile: ImportedFile | null = null;

    const detailsBatchId = lineRows?.[0]?.import_batch_id ?? row.importBatchId;
    if (detailsBatchId) {
      const { data, error } = await supabase
        .from("import_batches")
        .select("*")
        .eq("id", detailsBatchId)
        .maybeSingle();

      if (error) {
        setDetailsStatus(`Import batch not loaded: ${error.message}`);
        return;
      }

      batch = data;

      if (batch?.imported_file_id) {
        const { data: fileData, error: fileError } = await supabase
          .from("imported_files")
          .select("*")
          .eq("id", batch.imported_file_id)
          .maybeSingle();

        if (fileError) {
          setDetailsStatus(`Imported file metadata not loaded: ${fileError.message}`);
          return;
        }

        importedFile = fileData;
      }
    }

    if (batch) {
      setSelectedImportBatch({
        id: batch.id,
        batchRef: batch.id,
        fileName: importedFile?.file_name ?? "No source file metadata",
        totalRows: batch.total_rows,
        acceptedRows: batch.accepted_rows,
        rejectedRows: batch.rejected_rows,
        createdAt: batch.created_at
      });
    }

    setSelectedProductLines((lineRows ?? []).map((line: FeedMeProductSalesLine) => ({
      id: line.id,
      batchId: line.import_batch_id ?? "",
      batchRef: line.import_batch_id ?? "",
      businessDate: line.business_date,
      merchant: line.merchant ?? "FeedMe",
      fileName: importedFile?.file_name ?? "",
      createdAt: line.created_at,
      rowNumber: line.source_row_number,
      category: line.category ?? "",
      name: line.product_name,
      variant: line.variant ?? "",
      code: line.product_code ?? "",
      qty: Number(line.quantity ?? 0),
      gross: Number(line.gross ?? 0),
      discount: Number(line.discount ?? 0),
      nett: Number(line.nett ?? 0),
      matchedProductId: line.product_id,
      matchedProductName: line.matched_product_name
    })));
    setDetailsStatus("");
  }

  async function readReportFile(kind: "product" | "daily", file: File | null) {
    setUploadComplete(null);
    if (kind === "daily") setDailyReport(null); else setProductSalesSummary(null);
    setFileChecksums(current => ({ ...current, [kind]: "" }));
    setFileNames(current => ({ ...current, [kind]: file?.name ?? "" }));
    setReportErrors(current => ({ ...current, [kind]: "" }));
    setImportStatus("Select both reports for the same business day.");
    if (!file) return;
    setImportBusy(true);
    try {
      if (!/\.(xlsx|xls)$/i.test(file.name)) throw new Error("Please upload a FeedMe XLSX or XLS file.");
      if (file.size > 10 * 1024 * 1024) throw new Error("Report is too large. Export a single day (maximum 10 MB).");
      const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      const checksum = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, "0")).join("");
      if (kind === "daily") {
        const report = await parseFeedMeDailyWorkbook(file);
        if (report.merchant.toLowerCase() !== "atlantis bakehouse") throw new Error("This workspace accepts Atlantis Bakehouse reports.");
        if (report.rows.length !== 1 || report.start !== report.end) throw new Error("Export Daily Sales for one business day to match the Product Sales report.");
        setDailyReport(report);
      } else {
        const summary = await parseFeedMeProductSalesWorkbook(file, productCatalog);
        if (summary.merchant.toLowerCase() !== "atlantis bakehouse") throw new Error("This workspace accepts Atlantis Bakehouse reports.");
        setProductSalesSummary(summary);
      }
      setFileChecksums(current => ({ ...current, [kind]: checksum }));
    } catch (error) {
      setReportErrors(current => ({ ...current, [kind]: error instanceof Error ? error.message : "Report could not be read." }));
    } finally { setImportBusy(false); }
  }

  async function stageFeedMeImport() {
    if (!canStageImport || !dailyReport || !productSalesSummary) return;
    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;
    if (!supabase || !session) { setImportStatus("Sign in to save this daily sale."); return; }
    setImportBusy(true);
    setImportStatus("Checking both reports and saving one daily record...");
    try {
      const { data, error } = await supabase.rpc("import_feedme_daily_pair", {
        p_product: { file_name: fileNames.product, file_sha256: fileChecksums.product, merchant: productSalesSummary.merchant,
          rows: [{ date: productSalesSummary.businessDate, total_sales: productSalesSummary.totalSales, product_lines: productSalesSummary.productRows }] } as unknown as Json,
        p_daily: { file_name: fileNames.daily, file_sha256: fileChecksums.daily, merchant: dailyReport.merchant, rows: dailyReport.rows } as unknown as Json
      });
      if (error) throw error;
      const result = data as { batch_id: string; total_rows: number; new_days: number; linked_days: number; created_at: string };
      await loadSalesRows();
      setUploadComplete({ id: result.batch_id, batchRef: result.batch_id, fileName: `${fileNames.product} + ${fileNames.daily}`,
        totalRows: result.total_rows, acceptedRows: result.total_rows, rejectedRows: 0, createdAt: result.created_at,
        message: result.new_days ? `${productSalesSummary.businessDate}: one daily sales record created with both reports, pending review.`
          : `${productSalesSummary.businessDate}: existing daily record completed with both reports. No extra sales added.` });
    } catch (error) {
      setImportStatus(`Daily sale not saved: ${(error as Error).message ?? "Unknown error"}`);
    } finally { setImportBusy(false); }
  }

  function canApproveDailySale(row: DailySalesRow) {
    return row.status === "pending" || row.status === "draft";
  }

  async function approveDailySalesRow(row: DailySalesRow) {
    if (!canApproveDailySale(row)) return;

    const approvedAt = new Date().toISOString();
    const nextRows = rows.map((item) => (
      item.id === row.id
        ? { ...item, status: "approved" as ApprovalStatus }
        : item
    ));
    const record = salesSummaryRecord(nextRows);
    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session || !row.remoteId) {
      setSyncStatus("Daily sales record not approved. A live record and signed-in session are required.");
      return;
    }

    const { error } = await supabase
      .from("feedme_daily_sales")
      .update({ status: "approved", approved_by: session.user.id, approved_at: approvedAt })
      .eq("id", row.remoteId);

    if (error) {
      setSyncStatus(`Daily sales record not approved. Live update failed: ${error.message}`);
      return;
    }

    if (row.importBatchId) {
      const { error: batchError } = await supabase
        .from("import_batches")
        .update({ status: "accepted", approved_by: session.user.id, approved_at: approvedAt })
        .eq("id", row.importBatchId);

      if (batchError) {
        setSyncStatus(`Daily sale approved, but its import batch was not updated: ${batchError.message}`);
        return;
      }
    }

    persistDailyRows(nextRows);

    const erpResult = await upsertSupabaseErpRecord(supabase, SALES_ROUTE, record, SALES_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, SALES_ROUTE, "feedme_daily_sales_approved", record, SALES_SOURCE_TABLES);
    }

    setSyncStatus("Daily sales record approved.");
  }

  async function deleteDailySalesRow(row: DailySalesRow) {
    if (!(await confirmDestructiveAction({ itemName: `daily sales row ${row.date} - ${row.outletName}` }))) return;

    const nextRows = rows.filter((item) => item.id !== row.id);
    const record = salesSummaryRecord(nextRows);
    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session || !row.remoteId) {
      setSyncStatus("Daily sales record not deleted. A live record and signed-in session are required.");
      return;
    }

    const { error } = await supabase.from("feedme_daily_sales").delete().eq("id", row.remoteId);

    if (error) {
      setSyncStatus(`Daily sales record not deleted. Live delete failed: ${error.message}`);
      return;
    }

    persistDailyRows(nextRows);

    const erpResult = nextRows.length
      ? await upsertSupabaseErpRecord(supabase, SALES_ROUTE, record, SALES_SOURCE_TABLES)
      : await deleteSupabaseErpRecord(supabase, record.id);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, SALES_ROUTE, "feedme_daily_sales_deleted", record, SALES_SOURCE_TABLES);
    }

    setSyncStatus("Daily sales record deleted.");
  }

  const outlets = useMemo(() => Array.from(new Set(rows.map((row) => row.outletName))).sort((a, b) => a.localeCompare(b)), [rows]);
  const monthOptions = useMemo(() => (
    Array.from(new Set(rows.map((row) => row.date.slice(0, 7))))
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a))
  ), [rows]);
  const periodRows = useMemo(() => (
    periodFilter === "All" ? rows : rows.filter((row) => row.date.startsWith(periodFilter))
  ), [periodFilter, rows]);
  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const byOutlet = outletFilter === "All" ? periodRows : periodRows.filter((row) => row.outletName === outletFilter);

    if (!needle) return byOutlet;

    return byOutlet.filter((row) =>
      [row.date, row.outletName, row.status, row.sourceSystem, row.sourceRowId ?? "", row.importBatchId ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [outletFilter, periodRows, query]);

  const totalRevenue = filteredRows.reduce((sum, row) => sum + row.totalSales, 0);
  const pendingRows = filteredRows.filter((row) => row.status === "pending" || row.status === "draft").length;
  const latest = latestDate(filteredRows);
  const latestTotal = filteredRows.filter((row) => row.date === latest).reduce((sum, row) => sum + row.totalSales, 0);
  const periodRevenue = periodRows.reduce((sum, row) => sum + row.totalSales, 0);
  const periodVarianceRows = periodRows.filter((row) => row.paymentVerified && Math.abs(paymentTotal(row) - row.totalSales) > 0.01).length;
  const periodLabel = periodFilter === "All" ? "All records" : monthLabel(periodFilter);
  const chartMonth = periodFilter === "All" ? monthOptions[0] ?? "" : periodFilter;
  const monthlySalesTrend = useMemo(() => buildSalesTrend(rows, chartMonth), [chartMonth, rows]);
  const chartTrend = useMemo(() => trendInterval === "week" ? buildSalesTrend(rows, chartMonth, "week") : monthlySalesTrend, [chartMonth, rows, trendInterval, monthlySalesTrend]);
  const selectedProductLineTotal = selectedProductLines.reduce((sum, line) => sum + line.nett, 0);

  return (
    <>
      <FormDialog
        badge="FeedMe"
        closeLabel="Close FeedMe import staging"
        description="Select both FeedMe reports for the same day. We check the date, merchant and totals, then save one daily sales record."
        onClose={closeImportDialog}
        open={importDialogOpen}
        testId="feedme-import-dialog"
        title="Upload daily sales"
        widthClassName="max-w-4xl"
      >
        <div className="grid gap-4">
          {uploadComplete ? (
            <div className="grid gap-4 rounded-2xl border bg-emerald-50 p-5 text-emerald-950">
              <div className="flex items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-emerald-200 bg-background">
                  <RiShieldCheckLine className="size-5 text-emerald-600" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold">Upload complete</h3>
                  <p className="text-sm text-emerald-900">
                    {uploadComplete.message}
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="break-all font-medium">{uploadComplete.fileName}</p>
                  <p className="text-sm text-muted-foreground">{uploadComplete.totalRows} rows staged for Daily Sales Input.</p>
                </div>
                <Button onClick={closeImportDialog} type="button">
                  Close
                </Button>
              </div>
            </div>
          ) : (
          <>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            {(["product", "daily"] as const).map((kind, index) => <div className="grid min-w-0 content-start gap-2 rounded-2xl border bg-muted/20 p-4" key={kind}>
              <label className="font-semibold" htmlFor={`feedme-${kind}-file`}>{index + 1}. {kind === "product" ? "Product Sales report" : "Daily Sales report"} <span className="text-xs font-normal text-muted-foreground">Required</span></label>
              <p className="text-sm text-muted-foreground">{kind === "product" ? "Products sold, quantities and nett sales." : "Daily total and payment methods."}</p>
              <Input accept=".xlsx,.xls" id={`feedme-${kind}-file`} aria-label={`Upload ${kind === "product" ? "Product Sales" : "Daily Sales"} report`} data-testid={`feedme-${kind}-file-input`} key={`${kind}-${fileInputKey}`} disabled={importBusy} onChange={event => void readReportFile(kind, event.target.files?.[0] ?? null)} type="file" required />
              {fileNames[kind] ? <p className="break-all text-xs text-muted-foreground">{fileNames[kind]}</p> : null}
              {reportErrors[kind] ? <p className="text-sm text-destructive" role="alert">{reportErrors[kind]}</p> : fileChecksums[kind] ? <p className="text-xs text-emerald-700">Report checked</p> : null}
            </div>)}
          </div>

          {productSalesSummary ? (
            <div className="grid gap-4 rounded-2xl border bg-background p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">FeedMe Product Sales</p>
                  <h3 className="text-lg font-semibold">{productSalesSummary.merchant}</h3>
                  <p className="text-sm text-muted-foreground">Business date {productSalesSummary.businessDate}</p>
                </div>
                <Badge className="w-fit" variant={productSalesSummary.unmatchedProducts.length || !productSalesSummary.totalMatches ? "destructive" : "secondary"}>
                  {productSalesSummary.unmatchedProducts.length
                    ? "Needs product setup"
                    : productSalesSummary.totalMatches
                      ? "Catalog tally ok"
                      : "Total mismatch"}
                </Badge>
              </div>

              <div className="mobile-metrics grid gap-3 sm:grid-cols-5">
                <div className="rounded-2xl border bg-muted/20 p-3">
                  <p className="text-xs text-muted-foreground">Report date</p>
                  <p className="text-lg font-semibold">{productSalesSummary.businessDate}</p>
                </div>
                <div className="rounded-2xl border bg-muted/20 p-3">
                  <p className="text-xs text-muted-foreground">Nett total</p>
                  <p className="text-lg font-semibold">{displayMoney(productSalesSummary.totalSales)}</p>
                </div>
                <div className="rounded-2xl border bg-muted/20 p-3">
                  <p className="text-xs text-muted-foreground">Product rows</p>
                  <p className="text-lg font-semibold">{productSalesSummary.productRows.length}</p>
                </div>
                <div className="rounded-2xl border bg-muted/20 p-3">
                  <p className="text-xs text-muted-foreground">Line total</p>
                  <p className="text-lg font-semibold">{displayMoney(productSalesSummary.lineTotal)}</p>
                </div>
                <div className="rounded-2xl border bg-muted/20 p-3">
                  <p className="text-xs text-muted-foreground">Matched</p>
                  <p className="text-lg font-semibold text-emerald-600">{productRowsMatched}</p>
                </div>
              </div>

              {!productSalesSummary.totalMatches ? (
                <div className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
                  <RiAlertLine className="mt-0.5 size-4 text-destructive" />
                  <p>
                    FeedMe total {displayMoney(productSalesSummary.totalSales)} does not match product line total {displayMoney(productSalesSummary.lineTotal)}.
                  </p>
                </div>
              ) : productSalesSummary.unmatchedProducts.length ? (
                <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-3">
                  <div className="flex items-start gap-2">
                    <RiAlertLine className="mt-0.5 size-4 text-destructive" />
                    <div>
                      <p className="font-medium text-destructive">Add these products in Product Catalog first</p>
                      <p className="text-sm text-muted-foreground">The batch stays blocked until every FeedMe product matches the product side listing.</p>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-2">
                    {productSalesSummary.unmatchedProducts.slice(0, 8).map((product) => (
                      <div className="grid gap-2 rounded-xl bg-background p-3 text-sm sm:grid-cols-[1fr_auto_auto]" key={`${product.category}-${product.name}-${product.variant}`}>
                        <span>{[product.category, product.name, product.variant].filter(Boolean).join(" / ")}</span>
                        <span className="text-muted-foreground">{product.code || "No code"}</span>
                        <span className="font-medium">{displayMoney(product.nett)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2 rounded-2xl border bg-emerald-50 p-3 text-sm text-emerald-900">
                  <RiCheckboxCircleLine className="mt-0.5 size-4" />
                  <p>All uploaded products match active Product Catalog items. Each product row will be stored with its catalog product link.</p>
                </div>
              )}

              <details className="overflow-hidden rounded-2xl border">
                <summary className="cursor-pointer bg-muted/20 p-3 text-sm font-semibold">View product item rows ({productSalesSummary.productRows.length})</summary>
                <div className="flex flex-col gap-1 border-b bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium">Product item rows</p>
                    <p className="text-sm text-muted-foreground">Every uploaded FeedMe item is checked against Product Catalog before staging.</p>
                  </div>
                  <Badge className="w-fit" variant="secondary">{productRowsMatched}/{productSalesSummary.productRows.length} linked</Badge>
                </div>
                <div className="max-h-80 overflow-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Product item</TableHead>
                        <TableHead>Code</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead className="text-right">Nett</TableHead>
                        <TableHead>Product Catalog link</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {productSalesSummary.productRows.map((product) => (
                        <TableRow key={`${product.rowNumber}-${product.category}-${product.name}-${product.variant}`}>
                          <TableCell>
                            <div className="font-medium">{product.name}</div>
                            <p className="text-xs text-muted-foreground">{[product.category, product.variant].filter(Boolean).join(" / ") || "No category"}</p>
                          </TableCell>
                          <TableCell>{product.code || "-"}</TableCell>
                          <TableCell className="text-right">{product.qty}</TableCell>
                          <TableCell className="text-right">{displayMoney(product.nett)}</TableCell>
                          <TableCell>
                            {product.matchedProductName ? (
                              <Badge variant="secondary">{product.matchedProductName}</Badge>
                            ) : (
                              <Badge variant="destructive">Missing product</Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </details>
            </div>
          ) : null}

          {dailyReport ? (
            <section className="grid min-w-0 gap-3 rounded-2xl border bg-background p-4">
              <div><p className="text-xs text-muted-foreground">FeedMe Daily Sales → Atlantis</p><h3 className="font-semibold">{dailyReport.merchant}</h3><p className="text-sm">{dailyReport.start} – {dailyReport.end}</p></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0 rounded-xl border bg-muted/20 p-3"><p className="text-xs text-muted-foreground">Daily records</p><p className="text-lg font-semibold">{dailyReport.rows.length}</p><p className="text-xs text-muted-foreground">One per date</p></div>
                <div className="min-w-0 rounded-xl border bg-muted/20 p-3"><p className="text-xs text-muted-foreground">Nett total (RM)</p><p className="break-words text-lg font-semibold">{dailyReport.totalSales.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p><p className="text-xs text-muted-foreground">Summary excluded</p></div>
              </div>
              {dailyReport.rows.map(day => <div className="grid gap-2 rounded-xl border p-3" key={day.date}>
                <div className="flex flex-wrap justify-between gap-2"><strong>{day.date}</strong><strong>{displayMoney(day.total_sales)}</strong></div>
                <dl className="grid grid-cols-2 gap-2 text-sm">{(["cash", "card", "tng", "duitnow", "other"] as const).map(key => <div key={key}><dt className="text-muted-foreground">{{ cash: "Cash", card: "Card", tng: "TNG", duitnow: "DuitNow", other: "Other" }[key]}</dt><dd>{displayMoney(day[key])}</dd></div>)}</dl>
              </div>)}
            </section>
          ) : null}
          {importChecks.length ? <div className="grid gap-2 text-sm" aria-label="Daily record checks">{importChecks.map(check => <p className={`rounded-xl border p-3 ${check.blocked ? "border-destructive/30 text-destructive" : "text-emerald-800"}`} key={check.date}>{check.message}</p>)}</div> : null}

          <div className="flex flex-col gap-2 rounded-2xl border bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">Two reports → one daily record</p>
              <p aria-live="polite" role="status" className="text-sm text-muted-foreground">{importStatus}</p>
            </div>
            <div className="flex gap-2">
              <Button disabled={importBusy} onClick={closeImportDialog} type="button" variant="outline">Close</Button>
              <Button disabled={!canStageImport} onClick={() => void stageFeedMeImport()} type="button">
                <RiUploadCloud2Line className="size-4" />
                {importBusy ? "Checking…" : existingDay ? "Complete daily record" : "Create daily record"}
              </Button>
            </div>
          </div>
          </>
          )}
        </div>
      </FormDialog>

      <FormDialog
        badge="Daily Sales"
        closeLabel="Close daily sales details"
        description="Review the full Daily Sales row, payment breakdown, source batch and uploaded product item details."
        onClose={closeDailyRowDetails}
        open={Boolean(selectedDailyRow)}
        title="Daily Sales Details"
        widthClassName="max-w-4xl"
      >
        {selectedDailyRow ? (
          <div className="grid gap-4">
            <section className="grid gap-3 rounded-2xl border bg-muted/20 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="text-lg font-semibold">{selectedDailyRow.outletName}</h3>
                  <p className="text-sm text-muted-foreground">{selectedDailyRow.date} · FeedMe · {selectedDailyRow.reports.map(report => report.report_kind === "daily" ? "Daily Sales" : "Product Sales").join(" + ")}</p>
                </div>
                <Badge className="w-fit" variant="secondary">{selectedDailyRow.status}</Badge>
              </div>
              <div className="mobile-metrics grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Daily total (RM)</p>
                  <p className="text-base font-semibold sm:text-xl">{selectedDailyRow.totalSales.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                </div>
                <div className="rounded-2xl border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Payment total (RM)</p>
                  <p className="text-base font-semibold sm:text-xl">{selectedDailyRow.paymentVerified ? paymentTotal(selectedDailyRow).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "Not verified"}</p>
                </div>
                <div className="rounded-2xl border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Variance</p>
                  <p className="text-xl font-semibold">{selectedDailyRow.paymentVerified ? displayMoney(paymentTotal(selectedDailyRow) - selectedDailyRow.totalSales) : "—"}</p>
                </div>
                <div className="rounded-2xl border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Product rows</p>
                  <p className="text-xl font-semibold">{detailsStatus ? "—" : selectedProductLines.length}</p>
                </div>
              </div>
            </section>

            <section className="grid gap-3 rounded-2xl border bg-background p-4">
              <h3 className="font-semibold">Payment Breakdown</h3>
              {!selectedDailyRow.paymentVerified ? <p className="text-sm text-amber-700">Upload the Daily Sales report to verify payment methods. Product Sales reports do not contain payment amounts.</p> : <p className="text-sm text-emerald-700">Verified from the Daily Sales report.</p>}
              <div className="mobile-metrics grid gap-2 sm:grid-cols-5">
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Cash</p>
                  <p className="font-semibold">{selectedDailyRow.paymentVerified ? displayMoney(selectedDailyRow.cash) : "—"}</p>
                </div>
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Card</p>
                  <p className="font-semibold">{selectedDailyRow.paymentVerified ? displayMoney(selectedDailyRow.card) : "—"}</p>
                </div>
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">TNG</p>
                  <p className="font-semibold">{selectedDailyRow.paymentVerified ? displayMoney(selectedDailyRow.tng) : "—"}</p>
                </div>
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">DuitNow</p>
                  <p className="font-semibold">{selectedDailyRow.paymentVerified ? displayMoney(selectedDailyRow.duitnow) : "—"}</p>
                </div>
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Other</p>
                  <p className="font-semibold">{selectedDailyRow.paymentVerified ? displayMoney(selectedDailyRow.other) : "—"}</p>
                </div>
              </div>
            </section>

            <section className="grid gap-3 rounded-2xl border bg-background p-4">
              <h3 className="font-semibold">Source & Batch</h3>
              {selectedDailyRow.reports.map(report => <div className="grid min-w-0 gap-1 rounded-xl border p-3 text-sm" key={report.id}>
                <strong>{report.report_kind === "daily" ? "Daily Sales" : "Product Sales"} · FeedMe</strong>
                <p>{report.business_date} · {report.merchant} · {displayMoney(report.total_sales)}</p>
                <p className="break-all text-muted-foreground">{report.file_name}</p>
                <p className="text-xs text-muted-foreground">Uploaded {new Date(report.created_at).toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur" })}</p>
              </div>)}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Source row</p>
                  <p className="break-all font-medium">{selectedDailyRow.sourceRowId ?? "No source row id"}</p>
                </div>
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Batch reference</p>
                  <p className="break-all font-medium">{selectedDailyRow.importBatchId ?? "No batch reference"}</p>
                </div>
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">File</p>
                  <p className="break-all font-medium">{selectedImportBatch?.fileName ?? "No import batch file found"}</p>
                </div>
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Batch result</p>
                  <p className="font-medium">
                    {selectedImportBatch
                      ? `${selectedImportBatch.acceptedRows} accepted / ${selectedImportBatch.rejectedRows} review`
                      : "No import batch result"}
                  </p>
                </div>
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border bg-background">
              <div className="flex flex-col gap-1 border-b bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-semibold">Product Item Rows</h3>
                  <p className="text-sm text-muted-foreground">Uploaded FeedMe product rows linked to Product Catalog.</p>
                </div>
                <Badge className="w-fit" variant="secondary">{money(selectedProductLineTotal)}</Badge>
              </div>
              {detailsStatus ? <p className="p-4 text-sm text-muted-foreground" role="status">{detailsStatus}</p> : selectedProductLines.length ? (
                <div className="max-h-96 overflow-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Product</TableHead>
                        <TableHead>Code</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead className="text-right">Gross</TableHead>
                        <TableHead className="text-right">Discount</TableHead>
                        <TableHead className="text-right">Nett</TableHead>
                        <TableHead>Catalog link</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedProductLines.map((line) => (
                        <TableRow key={line.id}>
                          <TableCell className="whitespace-normal">
                            <div className="font-medium">{line.name}</div>
                            <p className="text-xs text-muted-foreground">{[line.category, line.variant].filter(Boolean).join(" / ") || "No category"}</p>
                          </TableCell>
                          <TableCell>{line.code || "-"}</TableCell>
                          <TableCell className="text-right">{line.qty}</TableCell>
                          <TableCell className="text-right">{money(line.gross)}</TableCell>
                          <TableCell className="text-right">{money(line.discount)}</TableCell>
                          <TableCell className="text-right font-medium">{money(line.nett)}</TableCell>
                          <TableCell className="whitespace-normal">{line.matchedProductName ?? "No product link"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="p-4 text-sm text-muted-foreground">
                  No product item rows are linked to this Daily Sales record.
                </div>
              )}
            </section>
          </div>
        ) : null}
      </FormDialog>

      <Card className="rounded-[1.75rem]" data-testid="daily-sales-input-console">
        <CardHeader>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <CardTitle>Daily Sales</CardTitle>
              <CardDescription>Upload both FeedMe reports together to create one record per day.</CardDescription>
            </div>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
              <Button className="gap-2" data-testid="feedme-header-upload" onClick={openImportDialog} type="button">
                <RiUploadCloud2Line className="size-4" /> Upload daily sales
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-6">
          <section className="grid gap-5 rounded-2xl border bg-muted/20 p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h3 className="font-semibold">Daily Sales Dashboard</h3>
                <p className="text-sm text-muted-foreground">Show all Daily Sales records, or choose a month to review.</p>
              </div>
              <div className="w-full lg:ml-auto lg:w-[220px]">
                <NativeSelect label="Daily sales period filter" onChange={setPeriodFilter} value={periodFilter}>
                  <option value="All">All records</option>
                  {monthOptions.map((month) => <option key={month} value={month}>{monthLabel(month)}</option>)}
                </NativeSelect>
              </div>
            </div>
            <div className="mobile-metrics grid gap-3 md:grid-cols-3">
              <MetricCard detail={`${periodRows.length} records in ${periodLabel}`} label="Atlantis Daily Sales" value={money(periodRevenue)} />
              <Card className="order-last col-span-2 rounded-[1.75rem] md:order-none md:col-span-1" data-testid="monthly-sales-line-chart">
                <CardHeader className="gap-1 pb-0">
                  <CardDescription>Monthly sales trend</CardDescription>
                  <CardTitle className="text-lg font-semibold">{chartMonth ? monthLabel(chartMonth) : "No month selected"}</CardTitle>
                  <div aria-label="Sales chart view" className="mt-2 grid grid-cols-2 gap-1 rounded-full border bg-muted/30 p-1" role="group">
                    {(["day", "week"] as const).map(interval => <Button
                      aria-pressed={trendInterval === interval}
                      className="min-h-11 rounded-full"
                      key={interval}
                      onClick={() => setTrendInterval(interval)}
                      size="sm"
                      type="button"
                      variant={trendInterval === interval ? "default" : "ghost"}
                    >{interval === "day" ? "By day" : "By week"}</Button>)}
                  </div>
                </CardHeader>
                <CardContent className="grid gap-2 px-4 pb-4">
                  {monthlySalesTrend.length ? (
                    <ChartContainer aria-label={`Sales in Malaysian ringgit by ${trendInterval}`} className="h-[184px] w-full aspect-auto" config={monthlySalesChartConfig} initialDimension={{ width: 320, height: 184 }}>
                      <LineChart key={`${chartMonth}-${trendInterval}`} accessibilityLayer data={chartTrend} margin={{ left: 0, right: 10, top: 12, bottom: 0 }}>
                        <CartesianGrid vertical={false} />
                        <XAxis
                          axisLine={false}
                          dataKey="label"
                          minTickGap={trendInterval === "week" ? 8 : 18}
                          tickLine={false}
                          tickMargin={8}
                        />
                        <YAxis
                          allowDecimals={false}
                          axisLine={false}
                          domain={[0, "auto"]}
                          tickCount={4}
                          tickFormatter={(value) => money(Number(value))}
                          tickLine={false}
                          tickMargin={6}
                          width={72}
                        />
                        <ChartTooltip
                          trigger={isMobile ? "click" : "hover"}
                          content={(
                            <ChartTooltipContent
                              formatter={(value) => (
                                <div className="flex min-w-36 items-center justify-between gap-4">
                                  <span className="text-muted-foreground">{trendInterval === "week" ? "Weekly sales" : "Daily sales"}</span>
                                  <span className="font-mono font-medium text-foreground">{new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(Number(value))}</span>
                                </div>
                              )}
                              labelFormatter={(_, payload) => payload[0]?.payload?.dateLabel ?? ""}
                            />
                          )}
                        />
                        <Line
                          activeDot={{ r: 5 }}
                          dataKey="sales"
                          dot={{ fill: "var(--color-sales)", r: 3, strokeWidth: 0 }}
                          stroke="var(--color-sales)"
                          strokeWidth={2.5}
                          type="monotone"
                        />
                      </LineChart>
                    </ChartContainer>
                  ) : (
                    <div className="grid h-[184px] place-items-center text-sm text-muted-foreground">No daily sales for this month.</div>
                  )}
                  <p className="text-xs text-muted-foreground">{monthlySalesTrend.length} reporting day{monthlySalesTrend.length === 1 ? "" : "s"}</p>
                  {trendInterval === "week" ? <p className="text-xs text-muted-foreground">Monday–Sunday totals. Only dates in this month are included.</p> : null}
                  {monthlySalesTrend.length ? <p className="text-xs text-muted-foreground">{isMobile ? "Tap" : "Hover over"} a point to see its sales amount.</p> : null}
                </CardContent>
              </Card>
              <MetricCard detail={`${periodRows.filter(row => !row.paymentVerified).length} days awaiting Daily Sales reports`} label="Payment Variances" value={`${periodVarianceRows}`} />
            </div>
          </section>

          <section className="mobile-metrics grid gap-4 md:grid-cols-4">
            <MetricCard detail={`${filteredRows.length} daily records`} label="All Daily Sales" value={money(totalRevenue)} />
            <MetricCard detail={latest || "No report date"} label="Latest Daily Total" value={money(latestTotal)} />
            <MetricCard detail="Draft or pending rows" label="Pending Review" value={`${pendingRows}`} />
            <MetricCard detail="Upload Daily Sales to verify tenders" label="Payments to Verify" value={`${filteredRows.filter(row => !row.paymentVerified).length}`} />
          </section>

        <div className="record-toolbar flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="font-semibold">Daily record listing</h3>
            <p className="text-sm text-muted-foreground">{filteredRows.length} records shown for {periodLabel}.</p>
          </div>
          <div className="record-filters grid gap-2 sm:grid-cols-[180px_180px_minmax(220px,1fr)]">
            <NativeSelect label="Month filter" onChange={setPeriodFilter} value={periodFilter}>
              <option value="All">All records</option>
              {monthOptions.map((month) => <option key={month} value={month}>{monthLabel(month)}</option>)}
            </NativeSelect>
            <NativeSelect label="Outlet filter" onChange={setOutletFilter} value={outletFilter}>
              <option value="All">All outlets</option>
              {outlets.map((outlet) => <option key={outlet} value={outlet}>{outlet}</option>)}
            </NativeSelect>
            <Input aria-label="Search daily sales" className="h-9" onChange={(event) => setQuery(event.target.value)} placeholder="Search date, outlet, batch" value={query} />
          </div>
        </div>



        <div className="record-list rounded-2xl border bg-background">
          <Table mobileBreakpoint="xl" className="min-w-[1120px] table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[110px]">Date</TableHead>
                <TableHead className="w-[150px]">Outlet</TableHead>
                <TableHead className="w-[120px]">Total</TableHead>
                <TableHead className="w-[190px]">Payments</TableHead>
                <TableHead className="w-[110px]">Status</TableHead>
                <TableHead className="w-[220px]">Source</TableHead>
                <TableHead className="w-[340px] text-right">Batch / Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!filteredRows.length ? (
                <TableRow>
                  <TableCell className="h-28 text-center text-muted-foreground" colSpan={7}>
                    No daily sales records yet.
                  </TableCell>
                </TableRow>
              ) : null}
              {filteredRows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.date}</TableCell>
                  <TableCell>{row.outletName}</TableCell>
                  <TableCell>{displayMoney(row.totalSales)}</TableCell>
                  <TableCell>
                    {row.paymentVerified ? <><span>{displayMoney(paymentTotal(row))}</span><p className="text-xs text-muted-foreground">Cash {displayMoney(row.cash)} / Card {displayMoney(row.card)}</p><p className="text-xs text-muted-foreground">DuitNow {displayMoney(row.duitnow)}</p></> : <span className="text-xs text-amber-700">Awaiting Daily Sales report</span>}
                  </TableCell>
                  <TableCell><Badge variant="secondary">{row.status}</Badge></TableCell>
                  <TableCell className="whitespace-normal">
                    <span className="font-medium">{row.reports.length ? row.reports.map(report => report.report_kind === "daily" ? "Daily Sales" : "Product Sales").join(" + ") : row.sourceSystem}</span>
                    <RecordDetails label="Source reference"><p className="break-all text-xs text-muted-foreground">{row.sourceRowId ?? "No source row id"}</p></RecordDetails>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="record-footer flex items-center justify-end gap-2">
                      <RecordDetails label="Import batch"><span className="inline-flex min-w-0 max-w-[115px] items-center justify-end gap-1 whitespace-normal break-all text-right text-xs">
                        <RiFileList3Line className="size-4 shrink-0" />
                        {row.importBatchId ?? "Pending"}
                      </span></RecordDetails>
                      <RecordActions label={`More actions for ${row.date} ${row.outletName}`}>
                        <Button aria-label={`View ${row.date} ${row.outletName}`} className="h-8 gap-1 px-2" onClick={() => void openDailyRowDetails(row)} size="sm" title="View daily sales details" type="button" variant="outline">
                        <RiEyeLine className="size-4" />
                        View
                      </Button>
                      {canApproveDailySale(row) ? (
                        <Button aria-label={`Approve ${row.date} ${row.outletName}`} className="h-8 gap-1 px-2 text-emerald-700" onClick={() => void approveDailySalesRow(row)} size="sm" type="button" variant="outline">
                          <RiCheckboxCircleLine className="size-4" />
                          Approve
                        </Button>
                      ) : null}
                      <Button aria-label={`Delete ${row.date} ${row.outletName}`} className="size-8 text-destructive" onClick={() => void deleteDailySalesRow(row)} size="icon" type="button" variant="outline">
                        <RiDeleteBinLine className="size-4" />
                      </Button>
                    </RecordActions>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        </CardContent>
      </Card>
    </>
  );
}
