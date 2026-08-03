import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const consoleSource = () => fs.readFileSync("components/onesystem/finance-control-console.tsx", "utf8");
const pageSource = () => fs.readFileSync("app/(dashboard)/finance/page.tsx", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");

test("Finance page uses the editable finance control console", () => {
  const source = pageSource();

  assert.equal(source.includes("FinanceControlConsole"), true);
  assert.equal(source.includes("StatusList"), false);
  assert.equal(source.includes("Finance Source Of Truth"), false);
  assert.equal(source.includes("ErpRouteConsole"), false);
});

test("Finance control console supports supplier bill, payout, correction and close editing", () => {
  const source = consoleSource();

  for (const token of [
    "Finance Control Desk",
    "Finance record type",
    "Finance reference",
    "Payee or record name",
    "Finance amount",
    "Finance status",
    "Finance record date",
    "Finance due date",
    "Finance source table",
    "Finance next action",
    "Finance notes",
    "Create finance record",
    "Save finance record",
    "Finance queue list",
    "Approve",
    "Move draft",
    "md:hidden",
    "md:block"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Finance control console links Supabase finance tables and Command Center records", () => {
  const source = consoleSource();

  for (const token of [
    ".from(\"supplier_bills\")",
    ".from(\"payouts\")",
    ".from(\"monthly_closes\")",
    ".from(\"finance_corrections\")",
    ".delete()",
    "deleteSupabaseErpRecord",
    "finance_record_deleted",
    "upsertSupabaseErpRecord",
    "saveLocalErpRecords(FINANCE_ROUTE",
    "logSupabaseErpRecordAction",
    "FINANCE_SOURCE_TABLES"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Finance control console does not accept local-only writes after Supabase failures", () => {
  const source = consoleSource();

  for (const token of [
    "Finance record not saved. Sign in for Supabase sync.",
    "Finance record not saved. Supabase finance write failed.",
    "Saving finance record to Supabase...",
    "Finance record not deleted. Sign in for Supabase delete.",
    "Finance record not deleted. Supabase finance delete failed:",
    "Deleting finance record from Supabase...",
    "const result = await syncFinanceRecord(record, nextRows);",
    "if (!result.ok) {",
    "const result = await syncDeleteFinanceRecord(record);"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  for (const token of [
    "Finance record saved locally. Supabase finance write pending.",
    "Finance record deleted locally. Supabase finance delete pending",
    "Finance record approved locally.",
    "Finance record moved to draft locally."
  ]) {
    assert.equal(source.includes(token), false, `${token} should be removed`);
  }
});

test("Database types include concrete finance tables used by the finance GUI", () => {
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
