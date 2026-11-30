import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const module = { exports: {} };
vm.runInNewContext(ts.transpileModule(readFileSync("lib/onesystem/company-dashboard-period.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText, { module, exports: module.exports, Intl, Date });
const { dashboardMonths, dashboardMonthLabel, rollupCompanyPeriod } = module.exports;

const row = (company, month, revenue, expense, ar = 0) => ({
  company_key: company, month_start: `${month}-01`, total_revenue: revenue,
  total_expenses: expense, outstanding_ar: ar, net_profit: Number(revenue) - Number(expense)
});
const rows = [
  row("combined", "2026-09", "300.50", "100.25", "25.50"),
  row("bakery", "2026-09", "100.50", "40.25", "10.50"),
  row("cafe", "2026-09", "200.00", "60.00", "15.00"),
  row("combined", "2026-10", "50.00", "80.00", "20.00"),
  row("cafe", "2026-10", "50.00", "80.00", "20.00"),
  row("combined", "2025-09", "10.00", "0.00")
];

test("All records sums months without double counting company breakdowns", () => {
  const result = rollupCompanyPeriod(rows, "combined", "all");
  assert.equal(result.total_revenue, 360.5);
  assert.equal(result.total_expenses, 180.25);
  assert.equal(result.outstanding_ar, 45.5);
  assert.equal(result.net_profit, 180.25);
});

test("month selection uses both year and month and filters every financial metric", () => {
  const result = rollupCompanyPeriod(rows, "combined", "2026-09");
  assert.equal(result.total_revenue, 300.5);
  assert.equal(result.total_expenses, 100.25);
  assert.equal(result.outstanding_ar, 25.5);
  assert.equal(result.net_profit, 200.25);
});

test("company and month filters compose, including losses", () => {
  const result = rollupCompanyPeriod(rows, "cafe", "2026-10");
  assert.equal(result.company_name, "Atlantis");
  assert.equal(result.total_revenue, 50);
  assert.equal(result.net_profit, -30);
  assert.equal(rollupCompanyPeriod(rows, "bakery", "2026-09").total_revenue, 100.5);
});

test("missing company or month shows zero instead of another company's totals", () => {
  for (const [company, month] of [["bakery", "2026-10"], ["combined", "2026-11"]]) {
    const result = rollupCompanyPeriod(rows, company, month);
    for (const field of ["total_revenue", "total_expenses", "outstanding_ar", "net_profit"]) assert.equal(result[field], 0);
  }
  assert.equal(rollupCompanyPeriod([], "combined", "all").total_revenue, 0);
});

test("available months are distinct, newest first, and labels are timezone-independent", () => {
  assert.deepEqual(Array.from(dashboardMonths(rows)), ["2026-10", "2026-09", "2025-09"]);
  assert.equal(dashboardMonthLabel("all"), "All records");
  assert.equal(dashboardMonthLabel("2026-10"), "October 2026");
});
