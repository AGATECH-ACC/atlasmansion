import { cateringJobs, expenses, feedmeSales, feedmeTotal, money, ontology } from "@/data/atlas";
import { defaultClient } from "@/lib/config/clients";
import { validateFeedMeImportRows } from "@/lib/input/validation";

export const activeClient = defaultClient;
export const navItems = activeClient.modules.filter((module) => module.enabled);

export const roles = [
  {
    name: "Owner",
    people: ["Chi Shiong"],
    access: "Full access, approvals, month close, reports, exports"
  },
  {
    name: "Manager",
    people: ["Raisa"],
    access: "Review daily close, prepare approvals, manage catering and operations"
  },
  {
    name: "Staff",
    people: ["Neoh Sea Mei", "Lim Chuan Hao"],
    access: "Enter sales, expenses, stock counts, production and wastage logs"
  },
  {
    name: "Accountant / Viewer",
    people: ["External"],
    access: "Read-only finance reports, exports and source documents"
  }
];

export const modules = [
  {
    name: "Command Center",
    route: "/company-dashboard",
    status: "Company overview",
    purpose: "Company performance, live department totals and operating health."
  },
  {
    name: "Sales",
    route: "/sales",
    status: "Daily input",
    purpose: "FeedMe kiosk and outlet daily reports, import validation and Supabase sales rollup."
  },
  {
    name: "Operation",
    route: "/operations",
    status: "Daily work",
    purpose: "Production, inventory, transfers, wastage and outlet execution."
  },
  {
    name: "Finance",
    route: "/finance",
    status: "Control",
    purpose: "Expenses, supplier bills, payouts, monthly P&L and approvals."
  },
  {
    name: "Marketing",
    route: "/marketing",
    status: "Demand",
    purpose: "Campaigns, channels, content calendar, promotions and customer segments."
  },
  {
    name: "HR",
    route: "/hr",
    status: "People",
    purpose: "Staff roles, shifts, attendance placeholders, onboarding and approvals."
  },
  {
    name: "Documents",
    route: "/documents",
    status: "Files",
    purpose: "Receipts, quotations, invoices, supplier bills, delivery proof, import files and attachments."
  },
  {
    name: "Wiki",
    route: "/wiki",
    status: "Ontology",
    purpose: "Business definitions, SOPs, process rules and entity relationships."
  },
  {
    name: "Settings",
    route: "/settings",
    status: "Client config",
    purpose: "Brand, outlets, approval thresholds, enabled modules and defaults."
  }
];

export const workflows = [
  {
    name: "Daily Close",
    owner: "Staff -> Manager -> Owner",
    steps: ["Import or enter FeedMe sales", "Review outlet totals", "Approve close", "Update Company Dashboard"],
    metric: "2 outlets pending review"
  },
  {
    name: "Expense Control",
    owner: "Staff -> Owner",
    steps: ["Capture expense", "Attach receipt", "Owner approves money impact", "Push to P&L"],
    metric: "RM 3,100 awaiting approval"
  },
  {
    name: "Catering Pipeline",
    owner: "Manager -> Owner",
    steps: ["Enquiry", "Quotation", "Deposit", "Production", "Fulfillment", "Balance", "Invoice"],
    metric: "3 active jobs"
  },
  {
    name: "Inventory Cycle",
    owner: "Staff -> Manager -> Owner",
    steps: ["Stock count", "Movement adjustment", "Low-stock alert", "Supplier purchase", "Approval"],
    metric: "5 items below reorder"
  },
  {
    name: "Kiosk Supply",
    owner: "Baker -> Kiosk Staff",
    steps: ["Production batch", "Transfer to kiosk", "Receive count", "Variance/wastage log"],
    metric: "RM 2,620 kiosk MTD"
  },
  {
    name: "Month Close",
    owner: "Manager -> Owner",
    steps: ["Aggregate income", "Lock expenses", "Review AR", "Snapshot P&L", "Approve close"],
    metric: "June 2026 open"
  }
];

export const importTemplates = [
  {
    name: "FeedMe Daily Sales",
    source: "FeedMe POS CSV",
    fields: ["date", "outlet", "cash", "card", "tng", "duitnow", "other", "total_sales"],
    status: "Required"
  },
  {
    name: "Lark Legacy Base",
    source: "Lark Base export",
    fields: ["table_name", "record_id", "record_date", "amount", "category", "notes"],
    status: "Migration"
  },
  {
    name: "Expense Import",
    source: "CSV + receipt folder",
    fields: ["date", "category", "amount", "supplier", "receipt_file", "entered_by"],
    status: "Required"
  },
  {
    name: "Catering Jobs",
    source: "CSV / manual",
    fields: ["job_ref", "client", "event_date", "total", "deposit", "balance", "status"],
    status: "Optional"
  }
];

export const rawFeedMeRows = [
  {
    sourceRowId: "feedme-001",
    date: "2026-06-10",
    outlet: "Main Outlet",
    cash: 900,
    card: 1320,
    tng: 610,
    duitnow: 420,
    other: 0,
    totalSales: 3250
  },
  {
    sourceRowId: "feedme-002",
    date: "2026-06-10",
    outlet: "Eco Botanic",
    cash: 360,
    card: 520,
    tng: 280,
    duitnow: 150,
    other: 0,
    totalSales: 1310
  },
  {
    sourceRowId: "feedme-003",
    date: "2026-06-10",
    outlet: "Main Outlet",
    cash: 100,
    card: 100,
    tng: 100,
    duitnow: 100,
    other: 0,
    totalSales: 500
  },
  {
    sourceRowId: "feedme-004",
    date: "10/06/2026",
    outlet: "Main Outlet",
    cash: 200,
    card: 180,
    tng: 90,
    duitnow: 30,
    other: 0,
    totalSales: 500
  }
];

export const importBatches = [
  {
    batchRef: "IMP-FEEDME-2026-006",
    sourceSystem: "FeedMe",
    fileName: "feedme-june-10.csv",
    status: "review",
    uploadedBy: "Raisa",
    totalRows: rawFeedMeRows.length,
    acceptedRows: validateFeedMeImportRows(rawFeedMeRows).filter((row) => row.status === "accepted").length,
    rejectedRows: validateFeedMeImportRows(rawFeedMeRows).filter((row) => row.status === "rejected").length
  },
  {
    batchRef: "IMP-LARK-LEGACY-001",
    sourceSystem: "Lark Base",
    fileName: "legacy-expenses-export.csv",
    status: "mapping",
    uploadedBy: "Chi Shiong",
    totalRows: 128,
    acceptedRows: 0,
    rejectedRows: 0
  }
];

export const importReviewRows = validateFeedMeImportRows(rawFeedMeRows);

export const fieldMappings = [
  { sourceField: "Outlet Name", targetField: "outlet", status: "Needs mapping", example: "Eco Botanic" },
  { sourceField: "Business Date", targetField: "date", status: "Normalize date", example: "10/06/2026" },
  { sourceField: "Grand Total", targetField: "totalSales", status: "Mapped", example: "500.00" },
  { sourceField: "TNG eWallet", targetField: "tng", status: "Mapped", example: "90.00" }
];

export const inventoryItems = [
  { name: "French butter", category: "Ingredients", onHand: 18, unit: "kg", reorderAt: 24, supplier: "Premium Dairy" },
  { name: "Bread flour", category: "Ingredients", onHand: 62, unit: "kg", reorderAt: 50, supplier: "Mills MY" },
  { name: "Chocolate batons", category: "Ingredients", onHand: 9, unit: "kg", reorderAt: 12, supplier: "Cacao House" },
  { name: "Gift box sleeves", category: "Packaging", onHand: 80, unit: "pcs", reorderAt: 120, supplier: "Box Studio" },
  { name: "Kiosk pastry bags", category: "Packaging", onHand: 260, unit: "pcs", reorderAt: 200, supplier: "PackPro" }
];

export const productionPlans = [
  { item: "Croissant", planned: 120, produced: 118, transfer: 36, wastage: 5 },
  { item: "Pain au Chocolat", planned: 70, produced: 72, transfer: 24, wastage: 3 },
  { item: "Canelé", planned: 60, produced: 60, transfer: 18, wastage: 2 },
  { item: "French Cookies Box", planned: 35, produced: 34, transfer: 8, wastage: 0 }
];

export const documents = [
  { name: "CAT-2026-001 quotation.pdf", type: "Quotation", owner: "Catering", status: "Sent" },
  { name: "June butter invoice.jpg", type: "Supplier Bill", owner: "Finance", status: "Approval needed" },
  { name: "Lalamove proof CAT-2026-001.png", type: "Delivery Proof", owner: "Operations", status: "Filed" },
  { name: "FeedMe June import.csv", type: "Import File", owner: "Finance", status: "Accepted" }
];

export const systemTables = [
  "profiles",
  "outlets",
  "product_categories",
  "products",
  "feedme_import_batches",
  "feedme_daily_sales",
  "payment_breakdowns",
  "expenses",
  "suppliers",
  "supplier_bills",
  "payouts",
  "monthly_closes",
  "clients",
  "enquiries",
  "catering_jobs",
  "quotations",
  "quotation_items",
  "payment_milestones",
  "invoices",
  "delivery_tasks",
  "production_plans",
  "production_batches",
  "batch_items",
  "stock_counts",
  "inventory_items",
  "inventory_movements",
  "wastage_logs",
  "approvals",
  "activity_logs",
  "imported_files",
  "import_batches",
  "import_rows",
  "field_mappings",
  "validation_errors",
  "attachments"
];

export function getFinancials() {
  const mainRevenue = feedmeSales
    .filter((row) => row.outlet === "Main Outlet")
    .reduce((sum, row) => sum + feedmeTotal(row), 0);
  const kioskRevenue = feedmeSales
    .filter((row) => row.outlet === "Eco Botanic Kiosk")
    .reduce((sum, row) => sum + feedmeTotal(row), 0);
  const cateringCollected = cateringJobs
    .filter((job) => job.depositPaid)
    .reduce((sum, job) => sum + job.depositAmount + (job.balancePaid ? job.balanceAmount : 0), 0);
  const expensesTotal = expenses.reduce((sum, row) => sum + row.amount, 0);
  const outstandingAR = cateringJobs.reduce((sum, job) => {
    const depositDue = job.depositPaid ? 0 : job.depositAmount;
    const balanceDue = job.balancePaid ? 0 : job.balanceAmount;
    return sum + depositDue + balanceDue;
  }, 0);
  const revenue = mainRevenue + kioskRevenue + cateringCollected;

  return {
    mainRevenue,
    kioskRevenue,
    cateringCollected,
    expensesTotal,
    outstandingAR,
    revenue,
    netProfit: revenue - expensesTotal,
    cashPosition: revenue - expensesTotal - 3100,
    debtExposure: 400000,
    grossMargin: Math.round(((revenue - expensesTotal) / revenue) * 100),
    revenueLabel: money(revenue)
  };
}

export { cateringJobs, expenses, feedmeSales, money, ontology };
