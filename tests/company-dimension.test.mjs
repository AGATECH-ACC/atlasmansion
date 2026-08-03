import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const schemaSource = () => fs.readFileSync("supabase/schema.sql", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");
const dashboardSource = () => fs.readFileSync("components/onesystem/company-dashboard-live-console.tsx", "utf8");
const salesSource = () => fs.readFileSync("components/onesystem/sales-pipeline-console.tsx", "utf8");
const expensesSource = () => fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");
const monthCloseSource = () => fs.readFileSync("components/onesystem/month-close-control-console.tsx", "utf8");

test("schema defines company dimension, allocations and company reporting views", () => {
  const source = schemaSource();

  for (const token of [
    "create table if not exists companies",
    "company_key text not null unique",
    "create table if not exists company_allocations",
    "allocation_percent numeric(5,2) not null",
    "company_allocations_owner_table_check",
    "create view company_finance_lines",
    "with (security_invoker = true)",
    "create view company_pnl_monthly",
    "insert into companies (company_key, name)",
    "('Main Outlet', 'main', (select id from companies where company_key = 'bakery'))",
    "('Eco Botanic Kiosk', 'kiosk', (select id from companies where company_key = 'cafe'))",
    "alter table companies enable row level security",
    "alter table company_allocations enable row level security",
    "grant select on company_finance_lines to authenticated",
    "grant select on company_pnl_monthly to authenticated"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("database types expose company tables and rollup views", () => {
  const source = dbTypesSource();

  for (const token of [
    "export type Company",
    "export type CompanyAllocation",
    "export type CompanyFinanceLine",
    "export type CompanyPnlMonthly",
    "company_id: string | null",
    "companies: Table<Company>",
    "company_allocations: Table<CompanyAllocation>",
    "company_finance_lines: View<CompanyFinanceLine>",
    "company_pnl_monthly: View<CompanyPnlMonthly>"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("company allocation controls are wired into catering, expenses, dashboard and month close", () => {
  const combined = [
    dashboardSource(),
    salesSource(),
    expensesSource(),
    monthCloseSource()
  ].join("\n");

  for (const token of [
    "Company split",
    "Atlas 100%",
    "Atlantis 100%",
    "Custom split",
    "company_allocations",
    "company_pnl_monthly",
    "company_finance_lines",
    "allocationLabel",
    "validateCompanyAllocations",
    "Atlas revenue",
    "Atlantis revenue"
  ]) {
    assert.equal(combined.includes(token), true, `${token} should be present`);
  }
});
