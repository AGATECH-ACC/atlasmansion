import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const consoleSource = () => fs.readFileSync("components/onesystem/daily-sales-input-console.tsx", "utf8");
const parserSource = () => fs.readFileSync("lib/onesystem/feedme-product-report.ts", "utf8");
const migrationSource = () => fs.readFileSync(fs.readdirSync("supabase/migrations").filter(name => name.endsWith("_feedme_daily_reports.sql")).map(name => `supabase/migrations/${name}`)[0], "utf8");
const pageSource = () => fs.readFileSync("app/(dashboard)/sales/page.tsx", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");
const schemaSource = () => fs.readFileSync("supabase/schema.sql", "utf8");

test("Sales page uses the FeedMe daily sales input console", () => {
  const source = pageSource();

  assert.equal(source.includes("DailySalesInputConsole"), true);
  assert.equal(source.includes("Daily Sales Input"), true);
  assert.equal(source.includes("Phase 1 daily habit"), true);
  assert.equal(source.includes("SalesPipelineConsole"), false);
  assert.equal(source.includes("cateringJobs.map"), false);
  assert.equal(source.includes("ErpRouteConsole"), false);
});

test("Daily sales input console focuses phase one on FeedMe daily sales only", () => {
  const source = consoleSource();

	for (const token of [
	  "Daily Sales Input",
	  "Daily Sales Dashboard",
	  "Show all Daily Sales records, or choose a month to review",
	  "periodFilter",
	  "monthOptions",
	  "monthLabel",
	  "Daily sales period filter",
	  "Month filter",
	  "All records",
	  "Daily record listing",
	  "Upload FeedMe report",
	  "feedme-header-upload",
	  "Monthly sales trend",
	  "monthly-sales-line-chart",
	  "monthlySalesTrend",
	  "ChartContainer",
	  "LineChart",
	  "feedme-import-dialog",
	  "openImportDialog",
	  "resetImportDialogState",
	  "Upload Product Sales",
    "Upload Daily Sales",
	  "Save report",
	  "Batch / Action",
	  "RiEyeLine",
	  "View daily sales details",
	  "Daily Sales Details",
	  "selectedDailyRow",
	  "Payment Breakdown",
	  "Source & Batch",
	  "RiDeleteBinLine",
	  "Approve",
	  "approveDailySalesRow",
	  "feedme_daily_sales_approved",
	  "deleteDailySalesRow",
	  "Search daily sales",
	  "FeedMe upload required",
	  "feedme_daily_sales",
	  "import_batches",
	  "import_rows",
	  "validation_errors",
	  "upsertSupabaseErpRecord",
	  "logSupabaseErpRecordAction",
    "Upload complete",
    "No daily sales records yet.",
    "import_feedme_report",
    "Awaiting Daily Sales report",
    "paymentVerified",
    'mobileBreakpoint="xl"',
    "record-list",
    "min-w-[1120px]",
    "table-fixed",
    "break-all"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  for (const token of [
    "Event Sales",
    "Atlantis Event Sales",
    "Atlas Event Sales",
    "Customer source",
    "Save event",
    "deleteEventSale",
    "EVENT_SALES_STORAGE_KEY",
    "atlantisEventShare",
    "atlasEventShare",
    "localStorage",
    "seedDailySalesRows",
    "saveLocalErpRecords",
    "loadLocalProductCatalog",
    "DAILY_SALES_STORAGE_KEY",
    "IMPORT_BATCHES_STORAGE_KEY",
    "IMPORT_ROWS_STORAGE_KEY",
    "PRODUCT_SALES_LINES_STORAGE_KEY",
    "FeedMe sample",
    "Refresh",
    "RiRefreshLine",
    "Save manual",
    "Manual Atlantis sales date",
    "Manual Atlantis daily sales amount",
    "Manual Atlantis daily sales saved to Supabase.",
    "feedme_daily_sales_manual_saved",
    "Atlantis FeedMe Daily Sales",
    "removeStoredProductRowsForDailySale"
  ]) {
    assert.equal(source.includes(token), false, `${token} should not be present on Daily Sales`);
  }

  assert.equal(source.includes('href="/finance/imports"'), false, "FeedMe upload actions should open in-page staging, not route away");
  assert.equal(source.includes("ImportCleanupConsole"), false, "FeedMe modal should stay simple and not embed the full import console");
});

test("Daily sales input console loads FeedMe rows from Supabase and import staging", () => {
  const source = consoleSource();

	for (const token of [
	  ".from(\"feedme_daily_sales\")",
	  ".from(\"feedme_daily_sales\").delete().eq(\"id\", row.remoteId)",
	  ".order(\"date\"",
	  "rowFromRemoteSale",
	  "ATLANTIS_OUTLET_NAME",
	  "outletName: ATLANTIS_OUTLET_NAME",
	  "void loadSalesRows();",
	  "salesSummaryRecord",
	  "FEEDME-DAILY-SALES",
	  "paymentTotal",
	  "periodVarianceRows",
	  "SALES_SOURCE_TABLES",
	  "Live data:",
	  "No local sales fallback is enabled.",
	  "feedme_daily_sales_deleted",
	  "FeedMe upload required"
	]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  assert.equal(
    source.includes("outletName: outlet?.name"),
    false,
    "Daily Sales should always present the Atlantis outlet label"
  );
});

test("Daily sales input console accepts FeedMe product sales XLSX and reconciles product catalog", () => {
  const source = consoleSource() + parserSource() + migrationSource();

  for (const token of [
    "parseFeedMeProductSalesWorkbook",
    "xlsx",
    "ProductSalesReportSummary",
    "productDisplayName",
    "Upload FeedMe report",
    ".xlsx,.xls",
    "feedme-report-file-input",
    "FeedMe Product Sales XLSX",
    "StoredProductSalesLine",
    "matchedProductId",
    "Product item rows",
    "Product Catalog link",
    "Each product row will be stored with its catalog product link",
    "Catalog tally ok",
    "Needs product setup",
    "Total mismatch",
    "Line total",
    "Fix unmatched products in Product Catalog before staging",
    "Fix the FeedMe workbook total mismatch before staging this report",
    "All uploaded products match active Product Catalog items",
    "Nett total",
    "feedme_product_sales_lines",
    ".from(\"imported_files\")",
    ".from(\"import_batches\")",
    "atlas.import_rows",
    "Saving and linking source reports to daily records"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Database types include concrete FeedMe sales and import tables used by the sales GUI", () => {
  const source = dbTypesSource();
  const schema = schemaSource();

  for (const token of [
    "export type FeedMeDailySale",
    "export type FeedMeProductSalesLine",
    "export type Outlet",
    "export type ImportBatch",
    "export type ImportRow",
    "export type ImportedFile",
    "export type ValidationError",
    "feedme_daily_sales: Table<FeedMeDailySale>",
    "feedme_product_sales_lines: Table<FeedMeProductSalesLine>",
    "outlets: Table<Outlet>",
    "imported_files: Table<ImportedFile>",
    "import_batches: Table<ImportBatch>",
    "import_rows: Table<ImportRow>",
    "validation_errors: Table<ValidationError>"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  for (const token of [
    "create table if not exists feedme_product_sales_lines",
    "product_id uuid references products(id)",
    "alter table feedme_product_sales_lines enable row level security"
  ]) {
    assert.equal(schema.includes(token), true, `${token} should be present`);
  }
});
