import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const consoleSource = () => fs.readFileSync("components/onesystem/operations-control-console.tsx", "utf8");
const pageSource = () => fs.readFileSync("app/(dashboard)/operations/page.tsx", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");

test("Operations page uses the editable operations control console", () => {
  const source = pageSource();

  assert.equal(source.includes("OperationsControlConsole"), true);
  assert.equal(source.includes("productionPlans.map"), false);
  assert.equal(source.includes("ErpRouteConsole"), false);
});

test("Operations control console supports production, transfer, review and responsive board views", () => {
  const source = consoleSource();

  for (const token of [
    "Operations Control Console",
    "Batch reference",
    "Production item",
    "Planned quantity",
    "Produced quantity",
    "Kiosk transfer quantity",
    "Kiosk received quantity",
    "Wastage quantity",
    "Add production",
    "Save production",
    "Review day",
    "Daily production board",
    "record-list",
    "<Table"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Operations control console links to Supabase and Command Center records", () => {
  const source = consoleSource();

  for (const token of [
    ".from(\"products\")",
    ".from(\"production_plans\")",
    ".from(\"production_batches\")",
    ".from(\"batch_items\")",
    ".from(\"outlet_transfers\")",
    ".from(\"wastage_logs\")",
    ".delete()",
    "existingBatch",
    ".eq(\"production_batch_id\", batch.id)",
    ".eq(\"product_id\", product.id)",
    "deleteSupabaseErpRecord",
    "production_row_deleted",
    "upsertSupabaseErpRecord",
    "saveLocalErpRecords(OPERATIONS_ROUTE",
    "logSupabaseErpRecordAction"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Operations control console does not accept local-only mutations after Supabase failures", () => {
  const source = consoleSource();

  for (const token of [
    "Production row not saved",
    "Transfer status not saved",
    "Production review not saved",
    "Production row not deleted",
    "Saving production row to Supabase",
    "Saving transfer status to Supabase",
    "Saving production review to Supabase",
    "Deleting production row from Supabase",
    "Route summary pending"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  for (const token of [
    "Production row saved locally",
    "Transfer status updated locally",
    "Production day reviewed locally",
    "Production row removed locally"
  ]) {
    assert.equal(source.includes(token), false, `${token} should be removed`);
  }
});

test("Database types include concrete operations tables used by the operations GUI", () => {
  const source = dbTypesSource();

  for (const token of [
    "export type Product",
    "export type ProductionPlan",
    "export type ProductionBatch",
    "export type BatchItem",
    "export type OutletTransfer",
    "export type WastageLog",
    "products: Table<Product>",
    "production_plans: Table<ProductionPlan>",
    "production_batches: Table<ProductionBatch>",
    "batch_items: Table<BatchItem>",
    "outlet_transfers: Table<OutletTransfer>",
    "wastage_logs: Table<WastageLog>"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});
