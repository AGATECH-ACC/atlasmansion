"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RiAlertLine,
  RiCheckboxCircleLine,
  RiDeleteBinLine,
  RiEyeLine,
  RiFileList3Line,
  RiRefreshLine,
  RiShieldCheckLine,
  RiUploadCloud2Line
} from "@remixicon/react";

import { FormDialog } from "@/components/onesystem/form-dialog";
import { MetricCard } from "@/components/onesystem/app-shell";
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
  deleteSupabaseErpRecord,
  type EditableErpRecord,
  getSupabaseSession,
  logSupabaseErpRecordAction,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import {
  productDisplayName,
  type ProductCatalogItem
} from "@/lib/onesystem/product-catalog";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv, type BrowserSupabaseClient } from "@/lib/supabase/browser";
import type {
  ApprovalStatus,
  FeedMeDailySale,
  FeedMeProductSalesLine,
  ImportBatch,
  ImportedFile,
  Outlet,
  Product,
  ProductCategory
} from "@/lib/db/types";
import { validateFeedMeImportRows, type FeedMeImportRow } from "@/lib/input/validation";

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
};

type SimpleImportBatch = {
  id: string;
  batchRef: string;
  fileName: string;
  totalRows: number;
  acceptedRows: number;
  rejectedRows: number;
  createdAt: string;
};

type ProductSalesLine = {
  rowNumber: number;
  category: string;
  name: string;
  variant: string;
  code: string;
  qty: number;
  gross: number;
  discount: number;
  nett: number;
  matchedProductId: string | null;
  matchedProductName: string | null;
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

type ProductSalesReportSummary = {
  type: "product-sales-xlsx";
  businessDate: string;
  merchant: string;
  totalSales: number;
  lineTotal: number;
  totalMatches: boolean;
  productRows: ProductSalesLine[];
  unmatchedProducts: ProductSalesLine[];
  dailyRow: FeedMeImportRow;
};

const SALES_ROUTE = "/sales";
const SALES_SOURCE_TABLES = ["feedme_daily_sales", "feedme_product_sales_lines", "outlets", "imported_files", "import_batches", "import_rows", "validation_errors"];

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

function numberValue(value: unknown) {
  const parsed = Number(String(value ?? "").replace(/[,\s]|RM/gi, "").trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function displayMoney(value: number) {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function todayIso() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
}

function normalizeProductToken(value: string) {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function catalogMatchKeys(product: ProductCatalogItem) {
  const names = new Set<string>();
  const name = normalizeProductToken(product.name);
  const display = normalizeProductToken(productDisplayName(product));
  const categoryName = normalizeProductToken(`${product.category} ${product.name}`);

  names.add(name);
  names.add(display);
  names.add(categoryName);

  if (product.orderCode) {
    names.add(normalizeProductToken(`${product.orderCode} ${product.name}`));
    names.add(normalizeProductToken(`${product.category} ${product.orderCode} ${product.name}`));
  }

  product.variants.forEach((variant) => {
    names.add(normalizeProductToken(`${product.name} ${variant.name}`));
    names.add(normalizeProductToken(`${product.category} ${product.name} ${variant.name}`));
  });

  return Array.from(names).filter(Boolean);
}

function createProductMatcher(products: ProductCatalogItem[]) {
  const exact = new Map<string, ProductCatalogItem>();

  products
    .filter((product) => product.active)
    .forEach((product) => {
      catalogMatchKeys(product).forEach((key) => {
        if (!exact.has(key)) {
          exact.set(key, product);
        }
      });
    });

  return (line: Pick<ProductSalesLine, "category" | "name" | "variant" | "code">) => {
    const candidates = [
      `${line.category} ${line.name} ${line.variant}`,
      `${line.name} ${line.variant}`,
      `${line.category} ${line.code} ${line.name}`,
      `${line.code} ${line.name}`,
      `${line.category} ${line.name}`,
      line.name
    ].map(normalizeProductToken).filter(Boolean);

    for (const candidate of candidates) {
      const match = exact.get(candidate);
      if (match) return match;
    }

    return null;
  };
}

function excelDateToIso(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  const text = String(value ?? "");
  const match = text.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);

  if (!match) return "";

  const [, day, month, year] = match;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

async function parseFeedMeProductSalesWorkbook(file: File, productCatalog: ProductCatalogItem[]): Promise<ProductSalesReportSummary> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Array<string | number | Date | null>>(firstSheet, {
    header: 1,
    blankrows: false,
    defval: ""
  });
  const businessDate = rows.map((row) => excelDateToIso(row.join(" "))).find(Boolean) ?? "";
  const merchantLine = rows.map((row) => row.join(" ")).find((line) => line.toLowerCase().includes("merchant:")) ?? "";
  const merchant = merchantLine.replace(/^\s*merchant:\s*/i, "").trim() || "FeedMe outlet";
  const headerIndex = rows.findIndex((row) =>
    row.map((cell) => String(cell).trim().toLowerCase()).includes("category") &&
    row.map((cell) => String(cell).trim().toLowerCase()).includes("nett")
  );

  if (headerIndex < 0) {
    throw new Error("Could not find the Product Sales header row.");
  }

  const headers = rows[headerIndex].map((cell) => String(cell).trim().toLowerCase());
  const column = (name: string) => headers.indexOf(name);
  const matchProduct = createProductMatcher(productCatalog);
  const dataRows = rows.slice(headerIndex + 1);
  const reportTotalRow = dataRows.find((row) => {
    const category = String(row[column("category")] ?? "").trim();
    const name = String(row[column("name")] ?? "").trim();

    return !category && !name && numberValue(row[column("nett")]) > 0;
  });
  const productRows = dataRows.flatMap((row, rowIndex) => {
    const name = String(row[column("name")] ?? "").trim();

    if (!name) return [];

    const line: ProductSalesLine = {
      rowNumber: headerIndex + rowIndex + 2,
      category: String(row[column("category")] ?? "").trim(),
      name,
      variant: String(row[column("variant")] ?? "").trim(),
      code: String(row[column("code")] ?? "").trim(),
      qty: numberValue(row[column("qty")]),
      gross: numberValue(row[column("gross")]),
      discount: numberValue(row[column("bill discount")]) + numberValue(row[column("item discount")]),
      nett: numberValue(row[column("nett")]),
      matchedProductId: null,
      matchedProductName: null
    };
    const matchedProduct = matchProduct(line);

    return [{
      ...line,
      matchedProductId: matchedProduct?.id ?? null,
      matchedProductName: matchedProduct ? productDisplayName(matchedProduct) : null
    }];
  });
  const lineTotal = Number(productRows.reduce((sum, row) => sum + row.nett, 0).toFixed(2));
  const reportedTotal = reportTotalRow ? numberValue(reportTotalRow[column("nett")]) : lineTotal;
  const totalSales = Number(reportedTotal.toFixed(2));
  const totalMatches = Math.abs(totalSales - lineTotal) <= 0.01;
  const sourceDate = businessDate || new Date().toISOString().slice(0, 10);
  const dailyRow: FeedMeImportRow = {
    sourceRowId: `feedme-product-sales-${sourceDate}`,
    date: sourceDate,
    outlet: "Atlantis",
    cash: totalSales,
    card: 0,
    tng: 0,
    duitnow: 0,
    other: 0,
    totalSales
  };

  return {
    type: "product-sales-xlsx",
    businessDate: sourceDate,
    merchant,
    totalSales,
    lineTotal,
    totalMatches,
    productRows,
    unmatchedProducts: productRows.filter((row) => !row.matchedProductName),
    dailyRow
  };
}

function splitCsvLine(line: string) {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const nextChar = line[index + 1];

    if (char === "\"" && nextChar === "\"") {
      current += "\"";
      index += 1;
      continue;
    }

    if (char === "\"") {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
      continue;
    }

    current += char;
  }

  cells.push(current.trim());
  return cells;
}

function normalizeHeader(header: string) {
  const key = header.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const aliases: Record<string, keyof FeedMeImportRow> = {
    sourcerowid: "sourceRowId",
    source_row_id: "sourceRowId",
    sourceid: "sourceRowId",
    source_id: "sourceRowId",
    row_id: "sourceRowId",
    date: "date",
    business_date: "date",
    outlet: "outlet",
    outlet_name: "outlet",
    cash: "cash",
    card: "card",
    tng: "tng",
    tng_ewallet: "tng",
    duitnow: "duitnow",
    duit_now: "duitnow",
    other: "other",
    total: "totalSales",
    totalsales: "totalSales",
    total_sales: "totalSales",
    grand_total: "totalSales"
  };

  return aliases[key] ?? key;
}

function parseCsv(text: string) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  if (lines.length < 2) {
    return [];
  }

  const headers = splitCsvLine(lines[0]).map(normalizeHeader);

  return lines.slice(1).map((line, index) => {
    const values = splitCsvLine(line);
    const row: Record<string, unknown> = {};

    headers.forEach((header, columnIndex) => {
      row[String(header)] = values[columnIndex] ?? "";
    });

    row.sourceRowId = String(row.sourceRowId || `csv-${index + 1}`);
    row.cash = numberValue(row.cash);
    row.card = numberValue(row.card);
    row.tng = numberValue(row.tng);
    row.duitnow = numberValue(row.duitnow);
    row.other = numberValue(row.other);
    row.totalSales = numberValue(row.totalSales);

    return row;
  });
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
    lockState: "Manual fallback allowed",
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

function rowFromRemoteSale(row: FeedMeDailySale, outletById: Map<string, Outlet>): DailySalesRow {
  const outlet = outletById.get(row.outlet_id);

  return {
    id: row.id,
    remoteId: row.id,
    outletId: row.outlet_id,
    date: row.date,
    outletName: outlet?.name ?? "Unmapped outlet",
    totalSales: Number(row.total_sales ?? 0),
    cash: Number(row.cash ?? 0),
    card: Number(row.card ?? 0),
    tng: Number(row.tng ?? 0),
    duitnow: Number(row.duitnow ?? 0),
    other: Number(row.other ?? 0),
    status: row.status,
    sourceSystem: row.source_system ?? "FeedMe",
    sourceRowId: row.source_row_id,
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

async function loadAtlantisOutlet(client: BrowserSupabaseClient) {
  const { data: company, error: companyError } = await client
    .from("companies")
    .select("id")
    .eq("company_key", "cafe")
    .maybeSingle();

  if (companyError || !company) {
    throw new Error(companyError?.message ?? "Atlantis company is missing from Supabase.");
  }

  const { data: outlet, error: outletError } = await client
    .from("outlets")
    .select("*")
    .eq("company_id", company.id)
    .eq("active", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (outletError || !outlet) {
    throw new Error(outletError?.message ?? "No active Atlantis outlet exists in Supabase.");
  }

  return outlet as Outlet;
}

export function DailySalesInputConsole() {
  const [rows, setRows] = useState<DailySalesRow[]>([]);
  const [query, setQuery] = useState("");
  const [outletFilter, setOutletFilter] = useState("All");
  const [periodFilter, setPeriodFilter] = useState("All");
  const [manualDailyDraft, setManualDailyDraft] = useState({ date: todayIso(), amount: "" });
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [uploadComplete, setUploadComplete] = useState<SimpleImportBatch | null>(null);
  const [csvText, setCsvText] = useState("");
  const [productSalesSummary, setProductSalesSummary] = useState<ProductSalesReportSummary | null>(null);
  const [productCatalog, setProductCatalog] = useState<ProductCatalogItem[]>([]);
  const [fileName, setFileName] = useState("feedme-upload.xlsx");
  const [fileInputKey, setFileInputKey] = useState(0);
  const [importStatus, setImportStatus] = useState("Upload a FeedMe XLSX product sales report.");
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Loading live Supabase daily sales" : "Supabase environment required");
  const [selectedDailyRow, setSelectedDailyRow] = useState<DailySalesRow | null>(null);
  const [selectedImportBatch, setSelectedImportBatch] = useState<SimpleImportBatch | null>(null);
  const [selectedProductLines, setSelectedProductLines] = useState<StoredProductSalesLine[]>([]);

  function persistDailyRows(nextRows: DailySalesRow[]) {
    setRows(nextRows);
  }

  async function loadSalesRows() {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setRows([]);
      setProductCatalog([]);
      setSyncStatus("Supabase environment required. No local sales fallback is enabled.");
      return;
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setRows([]);
      setProductCatalog([]);
      setSyncStatus("Sign in to load live Supabase daily sales.");
      return;
    }

    const [salesResult, outletResult, productResult, categoryResult] = await Promise.all([
      supabase.from("feedme_daily_sales").select("*").order("date", { ascending: false }).limit(120),
      supabase.from("outlets").select("*"),
      supabase.from("products").select("*").order("name", { ascending: true }),
      supabase.from("product_categories").select("*")
    ]);

    if (salesResult.error || outletResult.error || productResult.error || categoryResult.error) {
      setRows([]);
      setProductCatalog([]);
      setSyncStatus(`Live Supabase data not loaded. ${salesResult.error?.message ?? outletResult.error?.message ?? productResult.error?.message ?? categoryResult.error?.message}`);
      return;
    }

    const outletById = new Map((outletResult.data ?? []).map((outlet) => [outlet.id, outlet]));
    const remoteRows = (salesResult.data ?? []).map((row) => rowFromRemoteSale(row, outletById));
    const categoryById = new Map((categoryResult.data ?? []).map((category: ProductCategory) => [category.id, category.name]));
    const remoteProducts = (productResult.data ?? []).map((product: Product) => productFromRemote(product, categoryById));

    setRows(remoteRows);
    setProductCatalog(remoteProducts);
    setSyncStatus(`Live Supabase: ${remoteRows.length} daily sales record${remoteRows.length === 1 ? "" : "s"}.`);
  }

  useEffect(() => {
    void loadSalesRows();
  }, []);

  const previewRows = useMemo(() => validateFeedMeImportRows(parseCsv(csvText)), [csvText]);
  const previewAccepted = previewRows.filter((row) => row.status === "accepted").length;
  const previewRejected = previewRows.filter((row) => row.status === "rejected").length;
  const productRowsMatched = productSalesSummary
    ? productSalesSummary.productRows.length - productSalesSummary.unmatchedProducts.length
    : 0;
  const duplicateReport = useMemo(() => {
    if (!productSalesSummary) return null;

    const existingDailyRow = rows.find((row) => row.date === productSalesSummary.businessDate);

    if (existingDailyRow) {
      return {
        label: `${existingDailyRow.date} - ${existingDailyRow.outletName}`,
        source: existingDailyRow.sourceSystem
      };
    }

    return null;
  }, [productSalesSummary, rows]);
  const canStageImport = productSalesSummary
    ? productSalesSummary.productRows.length > 0 && productSalesSummary.unmatchedProducts.length === 0 && productSalesSummary.totalMatches && !duplicateReport
    : previewRows.length > 0;

  function resetImportDialogState() {
    setUploadComplete(null);
    setCsvText("");
    setProductSalesSummary(null);
    setFileName("feedme-upload.xlsx");
    setImportStatus("Upload a FeedMe XLSX product sales report.");
    setFileInputKey((current) => current + 1);
  }

  function openImportDialog() {
    resetImportDialogState();
    setImportDialogOpen(true);
  }

  function closeImportDialog() {
    resetImportDialogState();
    setImportDialogOpen(false);
  }

  function closeDailyRowDetails() {
    setSelectedDailyRow(null);
    setSelectedImportBatch(null);
    setSelectedProductLines([]);
  }

  async function openDailyRowDetails(row: DailySalesRow) {
    setSelectedDailyRow(row);
    setSelectedImportBatch(null);
    setSelectedProductLines([]);

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session || !row.remoteId) {
      setSyncStatus("Live Supabase row details require an authenticated remote record.");
      return;
    }

    const { data: lineRows, error: lineError } = await supabase
      .from("feedme_product_sales_lines")
      .select("*")
      .eq("feedme_daily_sale_id", row.remoteId)
      .order("source_row_number", { ascending: true });

    if (lineError) {
      setSyncStatus(`Product lines not loaded from Supabase: ${lineError.message}`);
      return;
    }

    let batch: ImportBatch | null = null;
    let importedFile: ImportedFile | null = null;

    if (row.importBatchId) {
      const { data, error } = await supabase
        .from("import_batches")
        .select("*")
        .eq("id", row.importBatchId)
        .maybeSingle();

      if (error) {
        setSyncStatus(`Import batch not loaded from Supabase: ${error.message}`);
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
          setSyncStatus(`Imported file metadata not loaded from Supabase: ${fileError.message}`);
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
  }

  async function readReportFile(file: File | null) {
    setUploadComplete(null);

    if (!file) {
      setCsvText("");
      setProductSalesSummary(null);
      setFileName("feedme-upload.xlsx");
      setImportStatus("Upload a FeedMe XLSX product sales report.");
      return;
    }

    setFileName(file.name);
    setProductSalesSummary(null);

    try {
      if (/\.(xlsx|xls)$/i.test(file.name)) {
        const summary = await parseFeedMeProductSalesWorkbook(file, productCatalog);
        setProductSalesSummary(summary);
        setCsvText("");
        setImportStatus(
          summary.unmatchedProducts.length
            ? `${summary.unmatchedProducts.length} products need Product Catalog setup before staging.`
            : !summary.totalMatches
              ? `Product line total ${displayMoney(summary.lineTotal)} does not match workbook total ${displayMoney(summary.totalSales)}.`
            : `${summary.productRows.length} products matched. ${displayMoney(summary.totalSales)} ready to stage for ${summary.businessDate}.`
        );
        return;
      }

      setCsvText("");
      setImportStatus("Please upload the FeedMe product sales XLSX file.");
    } catch (error) {
      setCsvText("");
      setImportStatus(error instanceof Error ? error.message : "FeedMe report could not be read.");
    }
  }

  async function stageFeedMeImport() {
    if (duplicateReport) {
      setImportStatus(`This report date already exists: ${duplicateReport.label}. Delete the old sales record before uploading it again.`);
      return;
    }

    if (productSalesSummary?.unmatchedProducts.length) {
      setImportStatus("Fix unmatched products in Product Catalog before staging this FeedMe report.");
      return;
    }

    if (productSalesSummary && !productSalesSummary.totalMatches) {
      setImportStatus("Fix the FeedMe workbook total mismatch before staging this report.");
      return;
    }

    if (!productSalesSummary) {
      setImportStatus("Upload a FeedMe XLSX product sales report before staging.");
      return;
    }

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session) {
      setImportStatus("Sign in to save this FeedMe import to Supabase.");
      return;
    }

    setImportStatus("Saving FeedMe file, batch, product rows and daily total to Supabase...");

    let createdFileId: string | null = null;
    let createdBatchId: string | null = null;
    let createdSaleId: string | null = null;

    try {
      const outlet = await loadAtlantisOutlet(supabase);
      const now = new Date().toISOString();
      const { data: importedFile, error: fileError } = await supabase
        .from("imported_files")
        .insert({
          source_system: "FeedMe",
          file_name: fileName,
          status: "uploaded",
          uploaded_by: session.user.id
        })
        .select()
        .single();

      if (fileError || !importedFile) throw new Error(fileError?.message ?? "Imported file metadata was not created.");
      createdFileId = importedFile.id;

      const { data: batch, error: batchError } = await supabase
        .from("import_batches")
        .insert({
          imported_file_id: importedFile.id,
          import_type: "FeedMe Product Sales XLSX",
          source_system: "FeedMe",
          status: "reviewed",
          total_rows: productSalesSummary.productRows.length,
          accepted_rows: productRowsMatched,
          rejected_rows: productSalesSummary.unmatchedProducts.length,
          reviewed_by: session.user.id,
          reviewed_at: now
        })
        .select()
        .single();

      if (batchError || !batch) throw new Error(batchError?.message ?? "Import batch was not created.");
      createdBatchId = batch.id;

      const { error: rowError } = await supabase.from("import_rows").insert(
        productSalesSummary.productRows.map((line) => ({
          import_batch_id: batch.id,
          source_row_id: `${productSalesSummary.dailyRow.sourceRowId}-${line.rowNumber}`,
          row_number: line.rowNumber,
          raw_data: line,
          normalized_data: line,
          status: "accepted" as const,
          target_table: "feedme_product_sales_lines"
        }))
      );

      if (rowError) throw new Error(rowError.message);

      const { data: dailySale, error: saleError } = await supabase
        .from("feedme_daily_sales")
        .insert({
          outlet_id: outlet.id,
          generic_import_batch_id: batch.id,
          source_system: "FeedMe Product Sales XLSX",
          source_row_id: productSalesSummary.dailyRow.sourceRowId,
          date: productSalesSummary.businessDate,
          total_sales: productSalesSummary.totalSales,
          cash: productSalesSummary.dailyRow.cash,
          card: productSalesSummary.dailyRow.card,
          tng: productSalesSummary.dailyRow.tng,
          duitnow: productSalesSummary.dailyRow.duitnow,
          other: productSalesSummary.dailyRow.other,
          status: "pending",
          entered_by: session.user.id
        })
        .select()
        .single();

      if (saleError || !dailySale) throw new Error(saleError?.message ?? "Daily sales row was not created.");
      createdSaleId = dailySale.id;

      const { error: productLineError } = await supabase.from("feedme_product_sales_lines").insert(
        productSalesSummary.productRows.map((line) => ({
          import_batch_id: batch.id,
          feedme_daily_sale_id: dailySale.id,
          product_id: line.matchedProductId,
          source_row_number: line.rowNumber,
          business_date: productSalesSummary.businessDate,
          merchant: productSalesSummary.merchant,
          category: line.category || null,
          product_name: line.name,
          variant: line.variant || null,
          product_code: line.code || null,
          quantity: line.qty,
          gross: line.gross,
          discount: line.discount,
          nett: line.nett,
          matched_product_name: line.matchedProductName,
          status: "accepted" as const
        }))
      );

      if (productLineError) throw new Error(productLineError.message);

      const pendingRow = rowFromRemoteSale(dailySale, new Map([[outlet.id, outlet]]));
      const nextDailyRows = [pendingRow, ...rows.filter((row) => row.id !== pendingRow.id)];
      const nextBatch: SimpleImportBatch = {
        id: batch.id,
        batchRef: batch.id,
        fileName,
        totalRows: batch.total_rows,
        acceptedRows: batch.accepted_rows,
        rejectedRows: batch.rejected_rows,
        createdAt: batch.created_at
      };

      persistDailyRows(nextDailyRows);
      setImportStatus(`${nextBatch.totalRows} rows saved to Supabase. ${nextBatch.acceptedRows} accepted, ${nextBatch.rejectedRows} need review.`);
      setUploadComplete(nextBatch);
      setCsvText("");
      setProductSalesSummary(null);
      setFileInputKey((current) => current + 1);

      const record = salesSummaryRecord(nextDailyRows);
      const erpResult = await upsertSupabaseErpRecord(supabase, SALES_ROUTE, record, SALES_SOURCE_TABLES);
      if (erpResult.ok) {
        await logSupabaseErpRecordAction(supabase, SALES_ROUTE, "feedme_daily_sales_imported", record, SALES_SOURCE_TABLES);
      }
      setSyncStatus(`Live Supabase: ${nextDailyRows.length} daily sales record${nextDailyRows.length === 1 ? "" : "s"}.`);
    } catch (error) {
      if (createdSaleId) await supabase.from("feedme_daily_sales").delete().eq("id", createdSaleId);
      if (createdBatchId) await supabase.from("import_batches").delete().eq("id", createdBatchId);
      if (createdFileId) await supabase.from("imported_files").delete().eq("id", createdFileId);
      setImportStatus(`FeedMe import not saved to Supabase: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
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
      setSyncStatus("Daily sales record not approved. A live Supabase row and session are required.");
      return;
    }

    const { error } = await supabase
      .from("feedme_daily_sales")
      .update({ status: "approved", approved_by: session.user.id, approved_at: approvedAt })
      .eq("id", row.remoteId);

    if (error) {
      setSyncStatus(`Daily sales record not approved. Supabase feedme_daily_sales update failed: ${error.message}`);
      return;
    }

    if (row.importBatchId) {
      const { error: batchError } = await supabase
        .from("import_batches")
        .update({ status: "accepted", approved_by: session.user.id, approved_at: approvedAt })
        .eq("id", row.importBatchId);

      if (batchError) {
        setSyncStatus(`Daily sale approved, but its Supabase import batch was not updated: ${batchError.message}`);
        return;
      }
    }

    persistDailyRows(nextRows);

    const erpResult = await upsertSupabaseErpRecord(supabase, SALES_ROUTE, record, SALES_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, SALES_ROUTE, "feedme_daily_sales_approved", record, SALES_SOURCE_TABLES);
    }

    setSyncStatus("Daily sales record approved in Supabase.");
  }

  async function deleteDailySalesRow(row: DailySalesRow) {
    if (!(await confirmDestructiveAction({ itemName: `daily sales row ${row.date} - ${row.outletName}` }))) return;

    const nextRows = rows.filter((item) => item.id !== row.id);
    const record = salesSummaryRecord(nextRows);
    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session || !row.remoteId) {
      setSyncStatus("Daily sales record not deleted. A live Supabase row and session are required.");
      return;
    }

    const { error } = await supabase.from("feedme_daily_sales").delete().eq("id", row.remoteId);

    if (error) {
      setSyncStatus(`Daily sales record not deleted. Supabase feedme_daily_sales delete failed: ${error.message}`);
      return;
    }

    persistDailyRows(nextRows);

    const erpResult = nextRows.length
      ? await upsertSupabaseErpRecord(supabase, SALES_ROUTE, record, SALES_SOURCE_TABLES)
      : await deleteSupabaseErpRecord(supabase, record.id);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, SALES_ROUTE, "feedme_daily_sales_deleted", record, SALES_SOURCE_TABLES);
    }

    setSyncStatus("Daily sales record deleted from Supabase.");
  }

  async function saveManualDailySale() {
    const amount = numberValue(manualDailyDraft.amount);
    const date = manualDailyDraft.date || todayIso();

    if (amount <= 0) {
      setSyncStatus("Enter the Atlantis daily sales amount before saving.");
      return;
    }

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session) {
      setSyncStatus("Manual daily sales not saved. Sign in to Supabase first.");
      return;
    }

    try {
      const outlet = await loadAtlantisOutlet(supabase);
      const approvedAt = new Date().toISOString();
      const { data, error } = await supabase
        .from("feedme_daily_sales")
        .upsert({
          outlet_id: outlet.id,
          generic_import_batch_id: null,
          source_system: "Manual Daily Sales",
          source_row_id: `manual-atlantis-${date}`,
          date,
          total_sales: amount,
          cash: amount,
          card: 0,
          tng: 0,
          duitnow: 0,
          other: 0,
          status: "approved",
          entered_by: session.user.id,
          approved_by: session.user.id,
          approved_at: approvedAt
        }, { onConflict: "outlet_id,date" })
        .select()
        .single();

      if (error || !data) {
        setSyncStatus(`Manual daily sales not saved to Supabase: ${error?.message ?? "No row returned."}`);
        return;
      }

      const nextRow = rowFromRemoteSale(data, new Map([[outlet.id, outlet]]));
      const nextRows = [nextRow, ...rows.filter((row) => row.id !== nextRow.id && !(row.outletId === outlet.id && row.date === date))];
      persistDailyRows(nextRows);
      setManualDailyDraft({ date, amount: "" });

      const record = salesSummaryRecord(nextRows);
      const erpResult = await upsertSupabaseErpRecord(supabase, SALES_ROUTE, record, SALES_SOURCE_TABLES);
      if (erpResult.ok) {
        await logSupabaseErpRecordAction(supabase, SALES_ROUTE, "feedme_daily_sales_manual_saved", record, SALES_SOURCE_TABLES);
      }
      setSyncStatus("Manual Atlantis daily sales saved to Supabase.");
    } catch (error) {
      setSyncStatus(`Manual daily sales not saved to Supabase: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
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
  const varianceRows = filteredRows.filter((row) => Math.abs(paymentTotal(row) - row.totalSales) > 0.01).length;
  const periodRevenue = periodRows.reduce((sum, row) => sum + row.totalSales, 0);
  const periodVarianceRows = periodRows.filter((row) => Math.abs(paymentTotal(row) - row.totalSales) > 0.01).length;
  const periodLabel = periodFilter === "All" ? "All records" : monthLabel(periodFilter);
  const selectedProductLineTotal = selectedProductLines.reduce((sum, line) => sum + line.nett, 0);

  return (
    <>
      <FormDialog
        badge="FeedMe"
        closeLabel="Close FeedMe import staging"
        description="Upload the FeedMe product sales XLSX, confirm the date, total and product catalog tally, then stage it for review."
        onClose={closeImportDialog}
        open={importDialogOpen}
        testId="feedme-import-dialog"
        title="Upload FeedMe Report"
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
                    {uploadComplete.acceptedRows} product rows staged from {uploadComplete.fileName}. The daily sales record is now pending review.
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{uploadComplete.batchRef}</p>
                  <p className="text-sm text-muted-foreground">{uploadComplete.totalRows} rows staged for Daily Sales Input.</p>
                </div>
                <Button onClick={closeImportDialog} type="button">
                  Close
                </Button>
              </div>
            </div>
          ) : (
          <>
          <div className="rounded-2xl border bg-muted/20 p-4">
            <div className="grid gap-3">
              <Input
                accept=".xlsx,.xls"
                aria-label="Upload FeedMe report"
                data-testid="feedme-report-file-input"
                key={fileInputKey}
                onChange={(event) => void readReportFile(event.target.files?.[0] ?? null)}
                type="file"
              />
            </div>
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

              <div className="grid gap-3 sm:grid-cols-5">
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

              {duplicateReport ? (
                <div className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
                  <RiAlertLine className="mt-0.5 size-4 text-destructive" />
                  <div>
                    <p className="font-medium text-destructive">This report date already exists</p>
                    <p className="text-muted-foreground">
                      {duplicateReport.label} is already loaded from {duplicateReport.source}. Delete the old sales record before uploading this date again.
                    </p>
                  </div>
                </div>
              ) : null}

              <div className="overflow-hidden rounded-2xl border">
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
              </div>
            </div>
          ) : null}

          {!productSalesSummary ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border bg-background p-3">
                <p className="text-xs text-muted-foreground">Rows</p>
                <p className="text-2xl font-semibold">{previewRows.length}</p>
              </div>
              <div className="rounded-2xl border bg-background p-3">
                <p className="text-xs text-muted-foreground">Accepted</p>
                <p className="text-2xl font-semibold text-emerald-600">{previewAccepted}</p>
              </div>
              <div className="rounded-2xl border bg-background p-3">
                <p className="text-xs text-muted-foreground">Needs review</p>
                <p className="text-2xl font-semibold text-amber-700">{previewRejected}</p>
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-2 rounded-2xl border bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">{fileName}</p>
              <p className="text-sm text-muted-foreground">{importStatus}</p>
            </div>
            <div className="flex gap-2">
              <Button onClick={closeImportDialog} type="button" variant="outline">Close</Button>
              <Button disabled={!canStageImport} onClick={() => void stageFeedMeImport()} type="button">
                <RiUploadCloud2Line className="size-4" />
                Stage batch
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
                  <p className="text-sm text-muted-foreground">{selectedDailyRow.date} - {selectedDailyRow.sourceSystem}</p>
                </div>
                <Badge className="w-fit" variant="secondary">{selectedDailyRow.status}</Badge>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Daily total</p>
                  <p className="text-xl font-semibold">{money(selectedDailyRow.totalSales)}</p>
                </div>
                <div className="rounded-2xl border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Payment total</p>
                  <p className="text-xl font-semibold">{money(paymentTotal(selectedDailyRow))}</p>
                </div>
                <div className="rounded-2xl border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Variance</p>
                  <p className="text-xl font-semibold">{money(paymentTotal(selectedDailyRow) - selectedDailyRow.totalSales)}</p>
                </div>
                <div className="rounded-2xl border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Product rows</p>
                  <p className="text-xl font-semibold">{selectedProductLines.length}</p>
                </div>
              </div>
            </section>

            <section className="grid gap-3 rounded-2xl border bg-background p-4">
              <h3 className="font-semibold">Payment Breakdown</h3>
              <div className="grid gap-2 sm:grid-cols-5">
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Cash</p>
                  <p className="font-semibold">{money(selectedDailyRow.cash)}</p>
                </div>
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Card</p>
                  <p className="font-semibold">{money(selectedDailyRow.card)}</p>
                </div>
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">TNG</p>
                  <p className="font-semibold">{money(selectedDailyRow.tng)}</p>
                </div>
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">DuitNow</p>
                  <p className="font-semibold">{money(selectedDailyRow.duitnow)}</p>
                </div>
                <div className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Other</p>
                  <p className="font-semibold">{money(selectedDailyRow.other)}</p>
                </div>
              </div>
            </section>

            <section className="grid gap-3 rounded-2xl border bg-background p-4">
              <h3 className="font-semibold">Source & Batch</h3>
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
              {selectedProductLines.length ? (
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
              <CardDescription>Phase 1 focuses on Atlantis FeedMe daily sales only.</CardDescription>
            </div>
            <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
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
            <div className="grid gap-3 md:grid-cols-3">
              <MetricCard detail={`${periodRows.length} records in ${periodLabel}`} label="Atlantis Daily Sales" value={money(periodRevenue)} />
              <MetricCard detail={periodLabel} label="Period" value={periodFilter === "All" ? "All" : periodFilter} />
              <MetricCard detail="Payment total mismatch" label="Variance Rows" value={`${periodVarianceRows}`} />
            </div>
          </section>

          <section className="grid gap-3 rounded-2xl border bg-background p-4">
            <div>
              <h3 className="font-semibold">Atlantis FeedMe Daily Sales</h3>
              <p className="text-sm text-muted-foreground">Upload the FeedMe XLSX report when available, or enter the daily total manually for now.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button className="gap-2" onClick={openImportDialog} type="button">
                <RiUploadCloud2Line className="size-4" /> Upload FeedMe report
              </Button>
              <Button className="gap-2" onClick={() => void loadSalesRows()} type="button" variant="outline">
                <RiRefreshLine className="size-4" /> Refresh
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-[160px_1fr_auto]">
              <Input
                aria-label="Manual Atlantis sales date"
                onChange={(event) => setManualDailyDraft((current) => ({ ...current, date: event.target.value }))}
                type="date"
                value={manualDailyDraft.date}
              />
              <Input
                aria-label="Manual Atlantis daily sales amount"
                inputMode="decimal"
                onChange={(event) => setManualDailyDraft((current) => ({ ...current, amount: event.target.value }))}
                placeholder="Atlantis daily total"
                value={manualDailyDraft.amount}
              />
              <Button onClick={() => void saveManualDailySale()} type="button" variant="outline">Save manual</Button>
            </div>
          </section>

          <section className="grid gap-4 md:grid-cols-4">
            <MetricCard detail={`${filteredRows.length} daily records`} label="All Daily Sales" value={money(totalRevenue)} />
            <MetricCard detail={latest || "No report date"} label="Latest Daily Total" value={money(latestTotal)} />
            <MetricCard detail="Draft or pending rows" label="Pending Review" value={`${pendingRows}`} />
            <MetricCard detail="Payment total mismatch" label="Variance Rows" value={`${varianceRows}`} />
          </section>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="font-semibold">Daily record listing</h3>
            <p className="text-sm text-muted-foreground">{filteredRows.length} records shown for {periodLabel}.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-[180px_180px_minmax(220px,1fr)]">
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

        <div className="grid gap-3 xl:hidden">
          {!filteredRows.length ? (
            <div className="rounded-2xl border bg-background p-6 text-center text-sm text-muted-foreground">
              No live daily sales records in Supabase.
            </div>
          ) : null}
          {filteredRows.map((row) => (
            <div className="rounded-2xl border bg-background p-4" key={`mobile-${row.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{row.outletName}</div>
                  <p className="text-xs text-muted-foreground">{row.date} - {row.sourceSystem}</p>
                </div>
                <Badge variant="secondary">{row.status}</Badge>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-muted-foreground">Total sales</p>
                  <p className="font-semibold">{money(row.totalSales)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Payments</p>
                  <p className="font-semibold">{money(paymentTotal(row))}</p>
                </div>
                <div className="col-span-2 min-w-0">
                  <p className="text-muted-foreground">Source</p>
                  <p className="font-semibold">{row.sourceSystem}</p>
                  <p className="break-all text-xs text-muted-foreground">{row.sourceRowId ?? "No source row id"}</p>
                </div>
                <div className="col-span-2 min-w-0">
                  <p className="text-muted-foreground">Batch</p>
                  <p className="inline-flex max-w-full items-center gap-1 break-all font-semibold">
                    <RiFileList3Line className="size-4 shrink-0" />
                    {row.importBatchId ?? "Pending"}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button className="gap-2" onClick={() => void openDailyRowDetails(row)} size="sm" type="button" variant="outline">
                  <RiEyeLine className="size-4" />
                  View
                </Button>
                {canApproveDailySale(row) ? (
                  <Button className="gap-2 text-emerald-700" onClick={() => void approveDailySalesRow(row)} size="sm" type="button" variant="outline">
                    <RiCheckboxCircleLine className="size-4" />
                    Approve
                  </Button>
                ) : null}
                <Button className="gap-2 text-destructive" onClick={() => void deleteDailySalesRow(row)} size="sm" type="button" variant="outline">
                  <RiDeleteBinLine className="size-4" />
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden rounded-2xl border bg-background xl:block">
          <Table className="min-w-[1120px] table-fixed">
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
                    No live daily sales records in Supabase.
                  </TableCell>
                </TableRow>
              ) : null}
              {filteredRows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.date}</TableCell>
                  <TableCell>{row.outletName}</TableCell>
                  <TableCell>{money(row.totalSales)}</TableCell>
                  <TableCell>
                    <span>{money(paymentTotal(row))}</span>
                    <p className="text-xs text-muted-foreground">Cash {money(row.cash)} / Card {money(row.card)}</p>
                  </TableCell>
                  <TableCell><Badge variant="secondary">{row.status}</Badge></TableCell>
                  <TableCell className="whitespace-normal">
                    <span className="font-medium">{row.sourceSystem}</span>
                    <p className="break-all text-xs text-muted-foreground">{row.sourceRowId ?? "No source row id"}</p>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <span className="inline-flex min-w-0 max-w-[115px] items-center justify-end gap-1 whitespace-normal break-all text-right text-xs">
                        <RiFileList3Line className="size-4 shrink-0" />
                        {row.importBatchId ?? "Pending"}
                      </span>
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
