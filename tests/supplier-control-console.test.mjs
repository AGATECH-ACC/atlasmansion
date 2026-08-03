import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const pageSource = () => fs.readFileSync("app/(dashboard)/supplier/page.tsx", "utf8");
const consoleSource = () => fs.readFileSync("components/onesystem/supplier-control-console.tsx", "utf8");
const routeSource = () => fs.readFileSync("data/erp-routes.ts", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");

test("Supplier page renders the supplier management console", () => {
  const source = pageSource();

  assert.equal(source.includes("SupplierControlConsole"), true);
  assert.equal(source.includes('activeHref="/supplier"'), true);
  assert.equal(source.includes("Supplier Management"), true);
});

test("Supplier console manages supplier master records", () => {
  const source = consoleSource();

  for (const token of [
    "Supplier Management",
    "Supplier list",
    "Add supplier",
    "Create supplier",
    "Edit supplier",
    "Search suppliers",
    "Supplier name",
    "Supplier category",
    "Supplier contact name",
    "Supplier phone",
    "Supplier email",
    "saveLocalSuppliers",
    "saveLocalErpRecords",
    "upsertSupabaseErpRecord",
    "logSupabaseErpRecordAction",
    "md:hidden",
    "md:block"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Supplier console syncs to Supabase suppliers table", () => {
  const source = consoleSource();

  for (const token of [
    ".from(\"suppliers\").select(\"*\").order(\"name\")",
    ".from(\"suppliers\").update(payload).eq(\"id\", row.remoteId).select().single()",
    ".from(\"suppliers\").upsert(payload, { onConflict: \"name\" }).select().single()",
    ".from(\"suppliers\").delete().eq(\"id\", row.remoteId)",
    "SUPPLIER_SOURCE_TABLES",
    "Supplier saved to Supabase",
    "Supplier not deleted. It may be referenced by expenses or purchases"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("ERP route map and database types include supplier management", () => {
  const route = routeSource();
  const dbTypes = dbTypesSource();

  for (const token of [
    '"/supplier"',
    "Supplier Management",
    "Supplier master records",
    "Create supplier",
    "Use in expenses"
  ]) {
    assert.equal(route.includes(token), true, `${token} should be present`);
  }

  for (const token of [
    "export type Supplier",
    "contact_name: string | null",
    "suppliers: Table<Supplier>"
  ]) {
    assert.equal(dbTypes.includes(token), true, `${token} should be present`);
  }
});
