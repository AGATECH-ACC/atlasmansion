import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const pageSource = () => fs.readFileSync("app/(dashboard)/company-dashboard/page.tsx", "utf8");
const consoleSource = () => fs.readFileSync("components/onesystem/company-dashboard-live-console.tsx", "utf8");

test("Company Dashboard page is a real Command Center child page", () => {
  const source = pageSource();

  assert.equal(source.includes("Company Dashboard"), true);
  assert.equal(source.includes('activeHref="/company-dashboard"'), true);
  assert.equal(source.includes("OneSystemShell"), true);
  assert.equal(source.includes("CompanyDashboardLiveConsole"), true);
  assert.equal(source.includes("feedmeSales.reduce"), false);
});

test("Company Dashboard live console reads every department from Supabase", () => {
  const source = consoleSource();

  [
    "createBrowserSupabaseClient",
    "feedme_daily_sales",
    "catering_jobs",
    "expenses",
    "erp_route_records",
    "production_batches",
    "outlet_transfers",
    "inventory_items",
    "stock_counts",
    "wastage_logs",
    "campaigns",
    "campaign_activities",
    "profiles",
    "staff_members",
    "outlet_shifts",
    "attachments",
    "activity_logs",
    "client_settings",
    "outlets",
    "products",
    "monthly_closes",
    "supplier_bills",
    "payouts",
    "finance_corrections",
    "imported_files",
    "import_batches",
    "import_rows",
    "validation_errors",
    "field_mappings",
    "clients",
    "enquiries",
    "quotations",
    "payment_milestones",
    "invoices",
    "delivery_tasks",
    "production_plans",
    "batch_items",
    "inventory_movements",
    "suppliers",
    "product_categories",
    "campaign_channels",
    "promotions",
    "customer_segments",
    "staff_outlet_access",
    "approvals",
    "Live Supabase",
    "Sign in required",
    "lockedDashboard",
    "localSalesDashboard",
    "localFeedMeRevenue",
    "erpRecordsStorageKey",
    "Sales daily summary",
    "atlas-maison-feedme-product-sales-lines",
    "Using local Sales upload data",
    "feedme_product_sales_lines"
  ].forEach((token) => assert.match(source, new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))));

  [
    "Seed Snapshot",
    "staticDashboard",
    "@/data/atlas",
    "feedmeSales",
    "cateringJobs",
    "expenses.reduce"
  ].forEach((token) => assert.equal(source.includes(token), false));

  [
    "Sales",
    "Operation",
    "Inventory",
    "Finance",
    "Marketing",
    "HR",
    "Documents",
    "Wiki",
    "Settings"
  ].forEach((department) => assert.match(source, new RegExp(department)));
});

test("Company Dashboard keeps lower operational drilldown sections removed", () => {
  const source = consoleSource();

  [
    "Company Performance",
    "Snapshot",
    "Included sales AR",
    "Enabled modules",
    "Data status",
    "RiBuilding2Line",
    "RiStore2Line",
    "RiBankCardLine",
    "RiDashboardLine",
    "RiFileList3Line"
  ].forEach((token) => assert.match(source, new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))));

  assert.equal(source.includes('label: "Command Center"'), false);
  assert.equal(source.includes('label: "Route records"'), false);

  [
    "Daily Close",
    "Expense Control",
    "Catering Pipeline",
    "Inventory Cycle",
    "Kiosk Supply",
    "Month Close",
    "sourceTables",
    "href: \"/finance/expenses\"",
    "href: \"/catering\"",
    "href: \"/inventory\"",
    "href: \"/operations\"",
    "href: \"/finance/month-close\""
  ].forEach((token) => assert.match(source, new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))));

  [
    "feedme_daily_sales",
    "expenses",
    "catering_jobs",
    "inventory_items",
    "production_batches",
    "monthly_closes"
  ].forEach((table) => assert.match(source, new RegExp(table)));

  [
    "Company Snapshot",
    "Company Setup",
    "Routine Control",
    "Live Table Coverage",
    "One page for live department data before opening a department workspace.",
    "Daily business routines, their owning departments and the live Supabase tables that prove them.",
    "Source-of-truth Supabase tables currently feeding each ERP department and routine."
  ].forEach((token) => assert.equal(source.includes(token), false, `${token} should stay removed`));
});
