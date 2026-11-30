import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const consoleSource = () => fs.readFileSync("components/onesystem/inventory-control-console.tsx", "utf8");
const pageSource = () => fs.readFileSync("app/(dashboard)/inventory/page.tsx", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");

test("Inventory page uses the editable inventory control console", () => {
  const source = pageSource();

  assert.equal(source.includes("InventoryControlConsole"), true);
  assert.equal(source.includes("inventoryItems.map"), false);
  assert.equal(source.includes("ErpRouteConsole"), false);
});

test("Inventory control console supports stock counts, reorder requests and responsive list views", () => {
  const source = consoleSource();

  for (const token of [
    "Inventory Control Console",
    "Inventory item name",
    "Stock quantity",
    "Reorder level",
    "Movement type",
    "Add count",
    "Save count",
    "Stock list",
    "Request",
    "Delete",
    "record-list",
    "<Table"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Inventory control console links to Supabase and Command Center records", () => {
  const source = consoleSource();

  for (const token of [
    ".from(\"suppliers\")",
    ".from(\"inventory_items\")",
    ".from(\"stock_counts\")",
    ".from(\"inventory_movements\")",
    ".delete()",
    "movementReferenceType",
    ".eq(\"inventory_item_id\", item.id)",
    "upsertSupabaseErpRecord",
    "saveLocalErpRecords(INVENTORY_ROUTE",
    "logSupabaseErpRecordAction"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Inventory control console does not accept local-only stock mutations after Supabase failures", () => {
  const source = consoleSource();

  for (const token of [
    "Stock count not saved. Add Supabase env to sync.",
    "Stock count not saved. Sign in for Supabase sync.",
    "Stock count not saved. Supabase inventory_items write failed:",
    "Stock count not saved. Supabase inventory_movements write failed:",
    "Saving stock count to Supabase...",
    "Saving purchase request to Supabase...",
    "Purchase request not saved. Supabase inventory_movements write failed:",
    "Archiving inventory item in Supabase...",
    "Inventory item not archived. Supabase inventory_items update failed:",
    "const result = await syncInventoryRow(nextRow, nextRows, draft.movementType);",
    "if (!result.ok) {",
    "persist(result.rows, result.status)"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  for (const token of [
    "Stock count saved locally. Supabase inventory_items write pending.",
    "Stock count saved locally. Sign in for Supabase sync.",
    "Purchase request created locally.",
    "Inventory item removed locally.",
    "Stock count synced."
  ]) {
    assert.equal(source.includes(token), false, `${token} should be removed`);
  }
});

test("Database types include concrete inventory tables used by the inventory GUI", () => {
  const source = dbTypesSource();

  for (const token of [
    "export type Supplier",
    "export type InventoryItem",
    "export type StockCount",
    "export type InventoryMovement",
    "suppliers: Table<Supplier>",
    "inventory_items: Table<InventoryItem>",
    "stock_counts: Table<StockCount>",
    "inventory_movements: Table<InventoryMovement>"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});
