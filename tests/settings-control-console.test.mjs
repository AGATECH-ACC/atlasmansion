import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const consoleSource = () => fs.readFileSync("components/onesystem/settings-control-console.tsx", "utf8");
const pageSource = () => fs.readFileSync("app/(dashboard)/settings/page.tsx", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");

test("Settings page uses the editable settings control console", () => {
  const source = pageSource();

  assert.equal(source.includes("SettingsControlConsole"), true);
  assert.equal(source.includes("StatusList"), false);
  assert.equal(source.includes("Enabled Modules"), false);
});

test("Settings control console edits client settings, outlets, categories, and module toggles", () => {
  const source = consoleSource();

  for (const token of [
    "Settings Control Console",
    "Save settings",
    "Module Toggles",
    "Outlets",
    "Product Categories",
    "Large Expense Approval",
    "Save settings",
    "md:hidden",
    "md:block"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Settings control console links to Supabase and Command Center records", () => {
  const source = consoleSource();

  for (const token of [
    ".from(\"client_settings\")",
    ".from(\"outlets\")",
    ".from(\"product_categories\")",
    ".select().single()",
    "syncedOutlet",
    "syncedCategory",
    ".delete()",
    "syncSettingsRouteRecord",
    "settings_outlet_deleted",
    "settings_category_deleted",
    "upsertSupabaseErpRecord",
    "saveLocalErpRecords(\"/settings\"",
    "logSupabaseErpRecordAction"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Database types include concrete settings tables used by the settings GUI", () => {
  const source = dbTypesSource();

  assert.equal(source.includes("export type ClientSettings"), true);
  assert.equal(source.includes("export type ProductCategory"), true);
  assert.equal(source.includes("client_settings: Table<ClientSettings>"), true);
  assert.equal(source.includes("product_categories: Table<ProductCategory>"), true);
});
