"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RiBankCardLine,
  RiBuilding2Line,
  RiDashboardLine,
  RiFileList3Line,
  RiStore2Line
} from "@remixicon/react";

import { CustomerInvoiceOverview } from "@/components/onesystem/customer-invoice-overview";
import { Button } from "@/components/ui/button";
import { modules } from "@/data/onesystem";
import { erpRecordsStorageKey } from "@/lib/onesystem/erp-record-store";
import { dashboardMonthLabel, dashboardMonths, rollupCompanyPeriod, type CompanyFilter, type MonthlyCompanyRollup } from "@/lib/onesystem/company-dashboard-period";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";

type DepartmentRow = {
  label: string;
  status: string;
  detail: string;
  href: string;
};

type RoutineRow = {
  name: string;
  owner: string;
  href: string;
  status: string;
  detail: string;
  sourceTables: string[];
};

type TableCoverageRow = {
  department: string;
  href: string;
  status: string;
  tables: Array<{ name: string; count: number }>;
};

type CompanyRollupRow = {
  company_key: CompanyFilter;
  company_name: string;
  total_revenue: number;
  total_expenses: number;
  outstanding_ar: number;
  net_profit: number;
};

type CompanyDashboardState = {
  source: "locked" | "supabase" | "local";
  syncStatus: string;
  totalRevenue: number;
  expenseTotal: number;
  netPosition: number;
  activeJobs: number;
  enabledModules: number;
  departmentRows: DepartmentRow[];
  routineRows: RoutineRow[];
  tableCoverageRows: TableCoverageRow[];
  outletRows: Array<{ name: string; type: string; status: string }>;
  companyRollups: CompanyRollupRow[];
  monthlyRollups: MonthlyCompanyRollup[] | null;
};

type StoredProductSalesLine = {
  id: string;
  batchId: string;
  batchRef: string;
  businessDate: string;
  merchant: string;
  fileName: string;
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
  createdAt: string;
};

type LocalImportRow = {
  normalizedData?: {
    totalSales?: number;
    status?: string;
  };
  rawData?: {
    totalSales?: number;
    status?: string;
  };
  status?: string;
};

type LocalErpRecord = {
  id?: string;
  amount?: string;
};

const PRODUCT_SALES_LINES_STORAGE_KEY = "atlas-maison-feedme-product-sales-lines";
const IMPORT_ROWS_STORAGE_KEY = "atlas-maison-import-rows";

function money(value: number) {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    maximumFractionDigits: 0
  }).format(value);
}

const lockedDashboard: CompanyDashboardState = {
  source: "locked",
  syncStatus: "Sign in to load live Supabase ERP data.",
  totalRevenue: 0,
  expenseTotal: 0,
  netPosition: 0,
  activeJobs: 0,
  enabledModules: modules.length,
  monthlyRollups: null,
  departmentRows: [
    { label: "Sales", status: "Sign in required", detail: "Live pipeline, invoices and receivables load after Supabase auth.", href: "/sales" },
    { label: "Operation", status: "Sign in required", detail: "Live batches, transfer, stock and wastage load after Supabase auth.", href: "/operations" },
    { label: "Inventory", status: "Sign in required", detail: "Live items, counts, movements and reorder controls load after Supabase auth.", href: "/inventory" },
    { label: "Finance", status: "Sign in required", detail: "Live revenue, expenses, supplier bills and payouts load after Supabase auth.", href: "/finance" },
    { label: "Marketing", status: "Sign in required", detail: "Live campaigns, promotions, segments and activities load after Supabase auth.", href: "/marketing" },
    { label: "HR", status: "Sign in required", detail: "Live staff profiles, outlet access and shift coverage load after Supabase auth.", href: "/hr" },
    { label: "Documents", status: "Sign in required", detail: "Live receipts, quotations, bills and import files load after Supabase auth.", href: "/documents" },
    { label: "Wiki", status: "Sign in required", detail: "Live SOPs, definitions and table-map changes load after Supabase auth.", href: "/wiki" },
    { label: "Settings", status: "Sign in required", detail: "Live client, outlet, product, category and default settings load after Supabase auth.", href: "/settings" }
  ],
  routineRows: [
    {
      name: "Daily Close",
      owner: "Staff -> Manager -> Owner",
      href: "/sales",
      status: "Sign in required",
      detail: "Live FeedMe daily sales load from Supabase after auth.",
      sourceTables: ["feedme_daily_sales"]
    },
    {
      name: "Expense Control",
      owner: "Staff -> Owner",
      href: "/finance/expenses",
      status: "Sign in required",
      detail: "Live expenses, attachments, supplier bills and approvals load from Supabase after auth.",
      sourceTables: ["expenses", "attachments", "supplier_bills"]
    },
    {
      name: "Catering Pipeline",
      owner: "Manager -> Owner",
      href: "/catering",
      status: "Sign in required",
      detail: "Live enquiries, quotations, deposits, delivery and invoices load from Supabase after auth.",
      sourceTables: ["catering_jobs", "payment_milestones", "invoices"]
    },
    {
      name: "Inventory Cycle",
      owner: "Staff -> Manager",
      href: "/inventory",
      status: "Sign in required",
      detail: "Live stock counts, movements, low stock and suppliers load from Supabase after auth.",
      sourceTables: ["inventory_items", "stock_counts", "inventory_movements"]
    },
    {
      name: "Kiosk Supply",
      owner: "Baker -> Kiosk Staff",
      href: "/operations",
      status: "Sign in required",
      detail: "Live production, transfers, receiving counts and wastage load from Supabase after auth.",
      sourceTables: ["production_batches", "outlet_transfers", "wastage_logs"]
    },
    {
      name: "Month Close",
      owner: "Manager -> Owner",
      href: "/finance/month-close",
      status: "Sign in required",
      detail: "Live monthly snapshots, corrections, approvals and activity logs load from Supabase after auth.",
      sourceTables: ["monthly_closes", "finance_corrections", "activity_logs"]
    }
  ],
  tableCoverageRows: [
    {
      department: "Finance",
      href: "/finance",
      status: "Auth required",
      tables: [
        { name: "expenses", count: 0 },
        { name: "supplier_bills", count: 0 },
        { name: "payouts", count: 0 },
        { name: "monthly_closes", count: 0 }
      ]
    },
    {
      department: "Sales / Catering",
      href: "/catering",
      status: "Auth required",
      tables: [
        { name: "catering_jobs", count: 0 },
        { name: "clients", count: 0 },
        { name: "quotations", count: 0 },
        { name: "invoices", count: 0 }
      ]
    },
    {
      department: "Operations / Inventory",
      href: "/operations",
      status: "Auth required",
      tables: [
        { name: "production_batches", count: 0 },
        { name: "batch_items", count: 0 },
        { name: "inventory_items", count: 0 },
        { name: "stock_counts", count: 0 }
      ]
    },
    {
      department: "System",
      href: "/settings",
      status: "Auth required",
      tables: [
        { name: "erp_route_records", count: 0 },
        { name: "attachments", count: 0 },
        { name: "approvals", count: 0 },
        { name: "activity_logs", count: 0 }
      ]
    }
  ],
  outletRows: [
    {
      name: "Supabase outlets",
      type: "live",
      status: "Sign in required"
    }
  ],
  companyRollups: [
    { company_key: "combined", company_name: "Combined", total_revenue: 0, total_expenses: 0, outstanding_ar: 0, net_profit: 0 },
    { company_key: "bakery", company_name: "Atlas", total_revenue: 0, total_expenses: 0, outstanding_ar: 0, net_profit: 0 },
    { company_key: "cafe", company_name: "Atlantis", total_revenue: 0, total_expenses: 0, outstanding_ar: 0, net_profit: 0 }
  ]
};

function sumRows<T extends Record<string, unknown>>(rows: T[], field: keyof T) {
  return rows.reduce((total, row) => total + Number(row[field] ?? 0), 0);
}

function tableErrorMessage(error: { message: string } | null | undefined) {
  return error?.message ?? null;
}

function countOf(result: { count: number | null }) {
  return result.count ?? 0;
}

function loadLocalState<T>(key: string, seed: T) {
  if (typeof window === "undefined") return seed;

  const raw = window.localStorage.getItem(key);

  if (!raw) return seed;

  try {
    return JSON.parse(raw) as T;
  } catch {
    return seed;
  }
}

function localFeedMeRevenue() {
  const productLines = loadLocalState<StoredProductSalesLine[]>(PRODUCT_SALES_LINES_STORAGE_KEY, []);

  if (productLines.length) {
    return {
      revenue: productLines.reduce((sum, row) => sum + Number(row.nett ?? 0), 0),
      rows: productLines.length,
      source: "FeedMe product item rows"
    };
  }

  const importRows = loadLocalState<LocalImportRow[]>(IMPORT_ROWS_STORAGE_KEY, []);
  const feedmeRows = importRows.filter((row) => row.status === "accepted" || row.normalizedData?.status === "accepted");
  const importRevenue = feedmeRows.reduce((sum, row) => sum + Number(row.normalizedData?.totalSales ?? row.rawData?.totalSales ?? 0), 0);

  if (importRevenue > 0) {
    return {
      revenue: importRevenue,
      rows: feedmeRows.length,
      source: "FeedMe staged daily rows"
    };
  }

  const salesRecords = loadLocalState<LocalErpRecord[]>(erpRecordsStorageKey("/sales"), []);
  const salesSummary = salesRecords.find((record) => record.id === "FEEDME-DAILY-SALES");
  const summaryRevenue = Number(String(salesSummary?.amount ?? "").replace(/[^\d.-]+/g, ""));

  return {
    revenue: Number.isFinite(summaryRevenue) ? summaryRevenue : 0,
    rows: summaryRevenue > 0 ? 1 : 0,
    source: "Sales daily summary"
  };
}

function localSalesDashboard(syncStatus = "Using local Sales upload data. Live Supabase dashboard unavailable."): CompanyDashboardState {
  const localSales = localFeedMeRevenue();
  const localRollups = [
    { company_key: "combined" as const, company_name: "Combined", total_revenue: localSales.revenue, total_expenses: 0, outstanding_ar: 0, net_profit: localSales.revenue },
    { company_key: "bakery" as const, company_name: "Atlas", total_revenue: localSales.revenue, total_expenses: 0, outstanding_ar: 0, net_profit: localSales.revenue },
    { company_key: "cafe" as const, company_name: "Atlantis", total_revenue: 0, total_expenses: 0, outstanding_ar: 0, net_profit: 0 }
  ];

  return {
    ...lockedDashboard,
    source: localSales.revenue > 0 ? "local" : "locked",
    syncStatus: localSales.revenue > 0 ? syncStatus : lockedDashboard.syncStatus,
    totalRevenue: localSales.revenue,
    netPosition: localSales.revenue,
    companyRollups: localRollups,
    routineRows: lockedDashboard.routineRows.map((row) => row.name === "Daily Close"
      ? {
          ...row,
          status: `${localSales.rows} local product rows`,
          detail: `${money(localSales.revenue)} from ${localSales.source}.`
        }
      : row),
    tableCoverageRows: lockedDashboard.tableCoverageRows.map((row) => row.department === "Sales / Catering"
      ? {
          ...row,
          status: `${localSales.rows} local sales rows`,
          tables: [
            { name: "feedme_product_sales_lines", count: localSales.rows },
            ...row.tables
          ]
        }
      : row)
  };
}

async function loadLiveDashboard(): Promise<CompanyDashboardState> {
  if (!hasBrowserSupabaseEnv()) {
    return localSalesDashboard("Using local Sales upload data. Supabase env is missing.");
  }

  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return localSalesDashboard("Using local Sales upload data. Supabase client unavailable.");
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    return localSalesDashboard("Using local Sales upload data. Sign in to load live Supabase dashboard.");
  }

  const [
    feedmeResult,
    cateringResult,
    expenseResult,
    routeRecordResult,
    productionBatchResult,
    transferResult,
    inventoryItemResult,
    stockCountResult,
    wastageResult,
    campaignResult,
    activityResult,
    profileResult,
    staffMemberResult,
    shiftResult,
    attachmentResult,
    activityLogResult,
    settingResult,
    outletResult,
    productResult,
    monthlyCloseResult,
    supplierBillResult,
    payoutResult,
    financeCorrectionResult,
    importBatchResult,
    importRowResult,
    importedFileResult,
    validationErrorResult,
    fieldMappingResult,
    clientResult,
    enquiryResult,
    quotationResult,
    paymentMilestoneResult,
    invoiceResult,
    deliveryTaskResult,
    productionPlanResult,
    batchItemResult,
    inventoryMovementResult,
    supplierResult,
    productCategoryResult,
    campaignChannelResult,
    promotionResult,
    customerSegmentResult,
    staffOutletAccessResult,
    approvalResult,
    companyPnlResult,
    financeReviewResult
  ] = await Promise.all([
    supabase.from("feedme_daily_sales").select("total_sales,status"),
    supabase.from("catering_jobs").select("total_amount,deposit_amount,balance_amount,deposit_paid_at,balance_paid_at,status"),
    supabase.from("expenses").select("amount,status"),
    supabase.from("erp_route_records").select("*", { count: "exact", head: true }),
    supabase.from("production_batches").select("*", { count: "exact", head: true }),
    supabase.from("outlet_transfers").select("*", { count: "exact", head: true }),
    supabase.from("inventory_items").select("reorder_level,active"),
    supabase.from("stock_counts").select("*", { count: "exact", head: true }),
    supabase.from("wastage_logs").select("*", { count: "exact", head: true }),
    supabase.from("campaigns").select("*", { count: "exact", head: true }),
    supabase.from("campaign_activities").select("*", { count: "exact", head: true }),
    supabase.from("profiles").select("active"),
    supabase.from("staff_members").select("active,employment_status"),
    supabase.from("outlet_shifts").select("*", { count: "exact", head: true }),
    supabase.from("attachments").select("*", { count: "exact", head: true }),
    supabase.from("activity_logs").select("*", { count: "exact", head: true }),
    supabase.from("client_settings").select("enabled_modules,business_name").limit(1).maybeSingle(),
    supabase.from("outlets").select("name,outlet_type,active").order("name", { ascending: true }),
    supabase.from("products").select("*", { count: "exact", head: true }),
    supabase.from("monthly_closes").select("*", { count: "exact", head: true }),
    supabase.from("supplier_bills").select("amount,status"),
    supabase.from("payouts").select("amount,status"),
    supabase.from("finance_corrections").select("*", { count: "exact", head: true }),
    supabase.from("import_batches").select("*", { count: "exact", head: true }),
    supabase.from("import_rows").select("*", { count: "exact", head: true }),
    supabase.from("imported_files").select("*", { count: "exact", head: true }),
    supabase.from("validation_errors").select("*", { count: "exact", head: true }),
    supabase.from("field_mappings").select("*", { count: "exact", head: true }),
    supabase.from("clients").select("*", { count: "exact", head: true }),
    supabase.from("enquiries").select("*", { count: "exact", head: true }),
    supabase.from("quotations").select("*", { count: "exact", head: true }),
    supabase.from("payment_milestones").select("*", { count: "exact", head: true }),
    supabase.from("invoices").select("*", { count: "exact", head: true }),
    supabase.from("delivery_tasks").select("*", { count: "exact", head: true }),
    supabase.from("production_plans").select("*", { count: "exact", head: true }),
    supabase.from("batch_items").select("*", { count: "exact", head: true }),
    supabase.from("inventory_movements").select("*", { count: "exact", head: true }),
    supabase.from("suppliers").select("*", { count: "exact", head: true }),
    supabase.from("product_categories").select("*", { count: "exact", head: true }),
    supabase.from("campaign_channels").select("*", { count: "exact", head: true }),
    supabase.from("promotions").select("*", { count: "exact", head: true }),
    supabase.from("customer_segments").select("*", { count: "exact", head: true }),
    supabase.from("staff_outlet_access").select("*", { count: "exact", head: true }),
    supabase.from("approvals").select("*", { count: "exact", head: true }),
    supabase.from("company_pnl_monthly").select("company_key,company_name,month_start,total_revenue,total_expenses,outstanding_ar,net_profit"),
    supabase.from("finance_review").select("source_id", { count: "exact", head: true }).not("issue", "is", null)
  ]);

  const criticalErrors = [
    feedmeResult.error,
    cateringResult.error,
    expenseResult.error,
    companyPnlResult.error,
    financeReviewResult.error
  ].map(tableErrorMessage).filter(Boolean);

  if (criticalErrors.length) {
    return { ...lockedDashboard, syncStatus: `Finance totals unavailable: ${criticalErrors[0]}` };
  }

  const feedmeRows = feedmeResult.data ?? [];
  const cateringRows = cateringResult.data ?? [];
  const expenseRows = expenseResult.data ?? [];
  const supplierBillRows = supplierBillResult.data ?? [];
  const payoutRows = payoutResult.data ?? [];
  const inventoryRows = inventoryItemResult.data ?? [];
  const profileRows = profileResult.data ?? [];
  const staffMemberRows = staffMemberResult.data ?? [];
  const outletRows = outletResult.data ?? [];
  const enabledModules = Array.isArray(settingResult.data?.enabled_modules)
    ? settingResult.data.enabled_modules.length
    : modules.length;
  const feedmeRevenue = sumRows(feedmeRows, "total_sales");
  const cateringRevenue = sumRows(cateringRows, "total_amount");
  const expenseTotal = sumRows(expenseRows, "amount");
  const supplierBillTotal = sumRows(supplierBillRows, "amount");
  const payoutTotal = sumRows(payoutRows, "amount");
  const combined = rollupCompanyPeriod(companyPnlResult.data ?? [], "combined", "all");
  const totalRevenue = combined.total_revenue;
  const financeOutflowTotal = combined.total_expenses;
  const netPosition = totalRevenue - financeOutflowTotal;
  const companyRollups = companyPnlResult.error ? [
    { company_key: "combined" as const, company_name: "Combined", total_revenue: totalRevenue, total_expenses: financeOutflowTotal, outstanding_ar: 0, net_profit: netPosition },
    { company_key: "bakery" as const, company_name: "Atlas", total_revenue: 0, total_expenses: 0, outstanding_ar: 0, net_profit: 0 },
    { company_key: "cafe" as const, company_name: "Atlantis", total_revenue: 0, total_expenses: 0, outstanding_ar: 0, net_profit: 0 }
  ] : (["combined", "bakery", "cafe"] as const).map(company => rollupCompanyPeriod(companyPnlResult.data ?? [], company, "all"));
  const activeJobs = cateringRows.filter((job) => job.status !== "completed" && job.status !== "cancelled").length;
  const unpaidJobs = cateringRows.filter((job) => !job.deposit_paid_at || !job.balance_paid_at).length;
  const pendingExpenseCount = expenseRows.filter((expense) => expense.status !== "approved").length;
  const activeInventory = inventoryRows.filter((item) => item.active).length;
  const staffCount = staffMemberRows.length
    ? staffMemberRows.filter((staff) => staff.active && staff.employment_status !== "inactive").length
    : profileRows.filter((profile) => profile.active).length;
  const liveOutletRows = outletRows.length
    ? outletRows.map((outlet) => ({
        name: outlet.name,
        type: outlet.outlet_type,
        status: outlet.active ? "Active" : "Inactive"
      }))
    : [];

  return {
    source: "supabase",
    syncStatus: companyPnlResult.error ? "Monthly totals unavailable. Showing the all-records fallback." : `Live P&L totals. ${financeReviewResult.count ?? 0} source records need review in Finance.`,
    totalRevenue,
    expenseTotal,
    netPosition,
    activeJobs,
    enabledModules,
    outletRows: liveOutletRows,
    companyRollups,
    monthlyRollups: companyPnlResult.error ? null : companyPnlResult.data ?? [],
    departmentRows: [
      { label: "Sales", status: `${cateringRows.length} jobs / ${unpaidJobs} unpaid`, detail: `${money(cateringRevenue)} across ${countOf(clientResult)} clients, ${countOf(quotationResult)} quotations and ${countOf(invoiceResult)} invoices`, href: "/sales" },
      { label: "Operation", status: `${countOf(productionBatchResult)} batches`, detail: `${countOf(productionPlanResult)} plans, ${countOf(batchItemResult)} batch items, ${countOf(transferResult)} transfers and ${countOf(wastageResult)} wastage logs`, href: "/operations" },
      { label: "Inventory", status: `${activeInventory} active items`, detail: `${countOf(stockCountResult)} stock counts, ${countOf(inventoryMovementResult)} movements and ${countOf(supplierResult)} suppliers`, href: "/inventory" },
      { label: "Finance", status: money(netPosition), detail: `${money(totalRevenue)} revenue less ${money(financeOutflowTotal)} expenses, supplier bills and payouts`, href: "/finance" },
      { label: "Marketing", status: `${countOf(campaignResult)} campaigns`, detail: `${countOf(campaignChannelResult)} channels, ${countOf(promotionResult)} promotions and ${countOf(customerSegmentResult)} segments`, href: "/marketing" },
      { label: "HR", status: `${staffCount} active staff`, detail: `${countOf(shiftResult)} shifts and ${countOf(staffOutletAccessResult)} outlet access assignments`, href: "/hr" },
      { label: "Documents", status: `${countOf(attachmentResult)} files`, detail: "Receipts, quotations, bills, delivery proof and imports", href: "/documents" },
      { label: "Wiki", status: `${countOf(activityLogResult)} audit logs`, detail: `${countOf(fieldMappingResult)} import/table mappings and business definition updates`, href: "/wiki" },
      { label: "Settings", status: `${enabledModules} modules`, detail: `${liveOutletRows.length} outlets, ${countOf(productCategoryResult)} categories and ${countOf(productResult)} products configured`, href: "/settings" }
    ],
    routineRows: [
      {
        name: "Daily Close",
        owner: "Staff -> Manager -> Owner",
        href: "/sales",
        status: `${feedmeRows.length} sales`,
        detail: `${money(feedmeRevenue)} from live FeedMe daily sales.`,
        sourceTables: ["feedme_daily_sales"]
      },
      {
        name: "Expense Control",
        owner: "Staff -> Owner",
        href: "/finance/expenses",
        status: `${expenseRows.length} expenses / ${pendingExpenseCount} pending`,
        detail: `${money(expenseTotal)} expenses, ${money(supplierBillTotal)} supplier bills and ${money(payoutTotal)} payouts tracked in Finance.`,
        sourceTables: ["expenses", "attachments", "supplier_bills", "payouts", "finance_corrections", "approvals"]
      },
      {
        name: "Catering Pipeline",
        owner: "Manager -> Owner",
        href: "/catering",
        status: `${cateringRows.length} jobs / ${unpaidJobs} unpaid`,
        detail: `${money(cateringRevenue)} live value with ${countOf(enquiryResult)} enquiries, ${countOf(paymentMilestoneResult)} milestones and ${countOf(deliveryTaskResult)} delivery tasks.`,
        sourceTables: ["clients", "enquiries", "catering_jobs", "quotations", "payment_milestones", "invoices", "delivery_tasks"]
      },
      {
        name: "Inventory Cycle",
        owner: "Staff -> Manager",
        href: "/inventory",
        status: `${activeInventory} items / ${stockCountResult.count ?? 0} counts`,
        detail: `${countOf(inventoryMovementResult)} stock movements and ${countOf(supplierResult)} suppliers feed the inventory department.`,
        sourceTables: ["suppliers", "product_categories", "products", "inventory_items", "stock_counts", "inventory_movements"]
      },
      {
        name: "Kiosk Supply",
        owner: "Baker -> Kiosk Staff",
        href: "/operations",
        status: `${productionBatchResult.count ?? 0} batches / ${transferResult.count ?? 0} transfers`,
        detail: `${wastageResult.count ?? 0} wastage logs complete the production-to-kiosk routine.`,
        sourceTables: ["production_plans", "production_batches", "batch_items", "outlet_transfers", "wastage_logs"]
      },
      {
        name: "Month Close",
        owner: "Manager -> Owner",
        href: "/finance/month-close",
        status: `${monthlyCloseResult.count ?? 0} closes / ${countOf(approvalResult)} approvals`,
        detail: "Monthly snapshots and corrections lock the business result after review.",
        sourceTables: ["monthly_closes", "finance_corrections", "approvals", "activity_logs"]
      }
    ],
    tableCoverageRows: [
      {
        department: "Finance",
        href: "/finance",
        status: `${expenseRows.length + supplierBillRows.length + payoutRows.length} money rows`,
        tables: [
          { name: "expenses", count: expenseRows.length },
          { name: "company_allocations", count: 0 },
          { name: "company_pnl_monthly", count: companyPnlResult.data?.length ?? 0 },
          { name: "supplier_bills", count: supplierBillRows.length },
          { name: "payouts", count: payoutRows.length },
          { name: "finance_corrections", count: countOf(financeCorrectionResult) },
          { name: "monthly_closes", count: countOf(monthlyCloseResult) },
          { name: "approvals", count: countOf(approvalResult) }
        ]
      },
      {
        department: "Sales / Catering",
        href: "/catering",
        status: `${cateringRows.length} jobs`,
        tables: [
          { name: "clients", count: countOf(clientResult) },
          { name: "enquiries", count: countOf(enquiryResult) },
          { name: "catering_jobs", count: cateringRows.length },
          { name: "quotations", count: countOf(quotationResult) },
          { name: "payment_milestones", count: countOf(paymentMilestoneResult) },
          { name: "invoices", count: countOf(invoiceResult) },
          { name: "delivery_tasks", count: countOf(deliveryTaskResult) }
        ]
      },
      {
        department: "Operations / Inventory",
        href: "/operations",
        status: `${countOf(productionBatchResult)} batches`,
        tables: [
          { name: "suppliers", count: countOf(supplierResult) },
          { name: "product_categories", count: countOf(productCategoryResult) },
          { name: "products", count: countOf(productResult) },
          { name: "inventory_items", count: inventoryRows.length },
          { name: "stock_counts", count: countOf(stockCountResult) },
          { name: "inventory_movements", count: countOf(inventoryMovementResult) },
          { name: "production_plans", count: countOf(productionPlanResult) },
          { name: "production_batches", count: countOf(productionBatchResult) },
          { name: "batch_items", count: countOf(batchItemResult) },
          { name: "outlet_transfers", count: countOf(transferResult) },
          { name: "wastage_logs", count: countOf(wastageResult) }
        ]
      },
      {
        department: "Marketing / HR / System",
        href: "/company-dashboard",
        status: `${countOf(campaignResult) + staffCount + countOf(attachmentResult)} records`,
        tables: [
          { name: "campaigns", count: countOf(campaignResult) },
          { name: "campaign_channels", count: countOf(campaignChannelResult) },
          { name: "promotions", count: countOf(promotionResult) },
          { name: "customer_segments", count: countOf(customerSegmentResult) },
          { name: "staff_members", count: staffMemberRows.length },
          { name: "staff_outlet_access", count: countOf(staffOutletAccessResult) },
          { name: "outlet_shifts", count: countOf(shiftResult) },
          { name: "attachments", count: countOf(attachmentResult) },
          { name: "activity_logs", count: countOf(activityLogResult) },
          { name: "erp_route_records", count: countOf(routeRecordResult) }
        ]
      }
    ]
  };
}

export function CompanyDashboardLiveConsole() {
  const [dashboard, setDashboard] = useState<CompanyDashboardState>(lockedDashboard);
  const [companyFilter, setCompanyFilter] = useState<CompanyFilter>("combined");
  const [monthFilter, setMonthFilter] = useState("all");
  const [invoiceMonths, setInvoiceMonths] = useState<string[]>([]);

  useEffect(() => {
    let mounted = true;

    loadLiveDashboard().then((nextDashboard) => {
      if (mounted) {
        setDashboard(nextDashboard);
      }
    }).catch(() => {
      if (mounted) setDashboard({ ...lockedDashboard, syncStatus: "Unable to load dashboard data. Please reload to try again." });
    });

    return () => {
      mounted = false;
    };
  }, []);

  const availableMonths = useMemo(() => [...new Set([...dashboardMonths(dashboard.monthlyRollups ?? []), ...invoiceMonths])].sort().reverse(), [dashboard.monthlyRollups, invoiceMonths]);
  const periodLabel = dashboardMonthLabel(monthFilter);
  const selectedRollup = useMemo(() => dashboard.monthlyRollups !== null
    ? rollupCompanyPeriod(dashboard.monthlyRollups, companyFilter, monthFilter)
    : dashboard.companyRollups.find((row) => row.company_key === companyFilter) ?? dashboard.companyRollups[0],
  [dashboard.monthlyRollups, dashboard.companyRollups, companyFilter, monthFilter]);
  const hasPeriodRecords = dashboard.monthlyRollups?.some(row => row.company_key === companyFilter && (monthFilter === "all" || row.month_start.startsWith(monthFilter))) ?? true;
  const netTone = selectedRollup.net_profit >= 0 ? "text-emerald-600" : "text-destructive";
  const headlineCards = useMemo(() => [
    { label: "Total Revenue", value: money(selectedRollup.total_revenue), detail: `${selectedRollup.company_name} approved and reconciled sales`, tone: "text-foreground", icon: RiStore2Line },
    { label: "Expenses", value: money(selectedRollup.total_expenses), detail: `${selectedRollup.company_name} approved expense allocation`, tone: "text-amber-700", icon: RiBankCardLine },
    { label: "Net Position", value: money(selectedRollup.net_profit), detail: "Revenue less allocated expenses", tone: netTone, icon: RiDashboardLine },
    { label: "Active Jobs", value: String(dashboard.activeJobs), detail: "Currently open · all companies and months", tone: "text-foreground", icon: RiFileList3Line }
  ], [dashboard.activeJobs, netTone, selectedRollup]);
  const operatingChecks = useMemo(() => [
    { label: "Included sales AR", value: money(selectedRollup.outstanding_ar), detail: "Current balances for sales in this period" },
    { label: "Enabled modules", value: String(dashboard.enabledModules), detail: "Live work areas" },
    { label: "Data status", value: dashboard.source === "supabase" ? "Live" : dashboard.source === "local" ? "Local" : "Locked", detail: dashboard.syncStatus }
  ], [dashboard.enabledModules, dashboard.source, dashboard.syncStatus, selectedRollup]);

  return (
    <div className="grid gap-6" data-testid="company-dashboard-live-console">
      <section className="grid gap-5 rounded-[1.75rem] border bg-background p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <RiBuilding2Line className="size-4" />
              Company Performance
            </div>
            <h2 className="mt-2 text-2xl font-semibold tracking-normal">{selectedRollup.company_name} Snapshot</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Approved and reconciled P&L totals. Unresolved records are excluded until reviewed in Finance.</p>
            <a href="/finance/pnl" className="mt-2 inline-flex min-h-11 items-center text-sm underline">Review P&L and export</a>
            <p className="mt-2 text-sm font-medium" aria-live="polite">Showing {periodLabel}</p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:items-end">
            <label className="flex items-center gap-3 text-sm font-medium">
              Period
              <select
                className="h-10 min-w-48 flex-1 rounded-xl border bg-background px-3 text-sm disabled:opacity-50"
                disabled={dashboard.monthlyRollups === null}
                onChange={event => setMonthFilter(event.target.value)}
                value={monthFilter}
              >
                <option value="all">All records</option>
                {availableMonths.map(month => <option key={month} value={month}>{dashboardMonthLabel(month)}</option>)}
              </select>
            </label>
            <div className="flex w-full flex-wrap gap-2 rounded-4xl border bg-muted/40 p-1 lg:w-auto">
              {dashboard.companyRollups.map((row) => (
                <Button
                  className="flex-1 lg:flex-none"
                  key={row.company_key}
                  onClick={() => setCompanyFilter(row.company_key)}
                  aria-pressed={companyFilter === row.company_key}
                  size="sm"
                  type="button"
                  variant={companyFilter === row.company_key ? "default" : "ghost"}
                >
                  {row.company_name}
                </Button>
              ))}
            </div>
          </div>
        </div>

        {!hasPeriodRecords ? <p role="status" className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">No financial records for {selectedRollup.company_name}{monthFilter === "all" ? "." : ` in ${periodLabel}.`}</p> : null}

        <div className="mobile-metrics dashboard-metrics grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {headlineCards.map((card) => {
            const Icon = card.icon;

            return (
              <div className="grid min-h-40 gap-4 rounded-2xl border bg-muted/30 p-4" key={card.label}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm text-muted-foreground">{card.label}</p>
                    <p className={`mt-2 text-3xl font-semibold tracking-normal ${card.tone}`}>{card.value}</p>
                  </div>
                  <div className="flex size-9 items-center justify-center rounded-full border bg-background">
                    <Icon className="size-4" />
                  </div>
                </div>
                <p className="self-end text-sm text-muted-foreground">{card.detail}</p>
              </div>
            );
          })}
        </div>

        <div className="mobile-metrics grid gap-3 md:grid-cols-3">
          {operatingChecks.map((item) => (
            <div className="rounded-2xl border bg-background px-4 py-3" key={item.label}>
              <p className="text-xs font-medium uppercase text-muted-foreground">{item.label}</p>
              <p className="mt-1 truncate text-lg font-semibold">{item.value}</p>
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>
      <CustomerInvoiceOverview month={monthFilter} company={companyFilter} onMonthsLoaded={setInvoiceMonths} />
    </div>
  );
}
