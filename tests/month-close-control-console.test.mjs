import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const pageSource = () => fs.readFileSync("app/(dashboard)/finance/month-close/page.tsx", "utf8");
const consoleSource = () => fs.readFileSync("components/onesystem/month-close-control-console.tsx", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");
const financeHelperSource = () => fs.readFileSync("lib/onesystem/finance.ts", "utf8");

test("Month close page uses editable month-close control console", () => {
  const source = pageSource();

  assert.equal(source.includes("MonthCloseControlConsole"), true);
  assert.equal(source.includes("MetricCard"), false);
  assert.equal(source.includes("StatusList"), false);
  assert.equal(source.includes("ErpRouteConsole"), false);
});

test("Month close control supports snapshot editing, approval and corrections", () => {
  const source = consoleSource();

  for (const token of [
    "Month Close Control",
    "Month start",
    "Atlas revenue",
    "Atlantis revenue",
    "Catering collected",
    "Total costs",
    "Outstanding AR",
    "Net profit",
    "Close status",
    "Refresh from ledgers",
    "Save draft",
    "Close month",
    "Request correction",
    "Delete close",
    "Close snapshots",
    "Close exceptions",
    "record-list",
    "<Table"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Month close control links local ledgers, Supabase and Command Center", () => {
  const source = consoleSource();

  for (const token of [
    "loadPhase1Records",
    "loadLocalSales",
    "calculateProfitAndLoss",
    ".from(\"monthly_closes\")",
    ".from(\"finance_corrections\")",
    ".select(\"*\").order(\"month_start\"",
    ".delete().eq(\"id\", snapshot.remoteId)",
    "upsertSupabaseErpRecord",
    "deleteSupabaseErpRecord",
    "saveLocalErpRecords(MONTH_CLOSE_ROUTE",
    "saveLocalErpRecords(FINANCE_ROUTE",
    "logSupabaseErpRecordAction"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Database types include concrete month-close finance tables", () => {
  const source = dbTypesSource();

  for (const token of [
    "export type SupplierBill",
    "export type Payout",
    "export type MonthlyClose",
    "export type FinanceCorrection",
    "supplier_bills: Table<SupplierBill>",
    "payouts: Table<Payout>",
    "monthly_closes: Table<MonthlyClose>",
    "finance_corrections: Table<FinanceCorrection>"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Finance helper uses typed supplier bill, payout and correction inputs", () => {
  const source = financeHelperSource();

  assert.equal(source.includes("Partial<SupplierBill>"), true);
  assert.equal(source.includes("Partial<Payout>"), true);
  assert.equal(source.includes("Partial<FinanceCorrection>"), true);
});
