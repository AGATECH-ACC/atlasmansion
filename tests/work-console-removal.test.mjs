import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const readIfExists = (path) => fs.existsSync(path) ? fs.readFileSync(path, "utf8") : "";

const pageFiles = [
  "app/(dashboard)/page.tsx",
  "app/(dashboard)/admin/page.tsx",
  "app/(dashboard)/sales/page.tsx",
  "app/(dashboard)/catering/page.tsx",
  "app/(dashboard)/catering/[jobRef]/page.tsx",
  "app/(dashboard)/operations/page.tsx",
  "app/(dashboard)/inventory/page.tsx",
  "app/(dashboard)/finance/page.tsx",
  "app/(dashboard)/finance/expenses/page.tsx",
  "app/(dashboard)/finance/month-close/page.tsx",
  "app/(dashboard)/documents/page.tsx",
  "app/(dashboard)/marketing/page.tsx",
  "app/(dashboard)/hr/page.tsx",
  "app/(dashboard)/wiki/page.tsx",
  "app/(dashboard)/settings/page.tsx"
];

test("dashboard pages no longer render shared work consoles", () => {
  for (const pageFile of pageFiles) {
    const source = readIfExists(pageFile);

    assert.equal(source.includes("ErpRouteConsole"), false, `${pageFile} should not import or render ErpRouteConsole`);
  }
});

test("shared work-console components are removed", () => {
  for (const removedFile of [
    "components/onesystem/erp-route-console.tsx",
    "components/onesystem/erp-record-data-table.tsx",
    "components/onesystem/erp-command-center-hub.tsx"
  ]) {
    assert.equal(fs.existsSync(removedFile), false, `${removedFile} should be removed`);
  }
});

test("route-record backend API is removed from schema and generated types", () => {
  const schema = readIfExists("supabase/schema.sql");
  const dbTypes = readIfExists("lib/db/types.ts");
  const store = readIfExists("lib/onesystem/erp-record-store.ts");

  assert.equal(schema.includes("erp_page_records"), false);
  assert.equal(dbTypes.includes("ErpPageRecord"), false);
  assert.equal(dbTypes.includes("erp_page_records"), false);
  assert.equal(store.includes(".from(\"erp_page_records\")"), false);
  assert.equal(store.includes("owner_table: \"erp_page_records\""), false);
});
