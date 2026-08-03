import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const consoleSource = () => fs.readFileSync("components/onesystem/import-cleanup-console.tsx", "utf8");
const schemaSource = () => fs.readFileSync("supabase/schema.sql", "utf8");

test("Finance imports page is removed from the active ERP surface", () => {
  assert.equal(fs.existsSync("app/(dashboard)/finance/imports/page.tsx"), false);
});

test("Import cleanup console supports upload, row fixing, approval and mapping edits", () => {
  const source = consoleSource();

  for (const token of [
    "Import Cleanup Console",
    "Upload import CSV",
    "Paste import CSV",
    "Upload and review",
    "Approve accepted rows",
    "Export rejected rows",
    "Delete batch",
    "Fix selected row",
    "Save row fix",
    "Field Mapping Editor",
    "Save mapping template",
    "sourcerowid",
    "totalsales",
    "md:hidden",
    "md:block"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Import cleanup console links imports to Supabase and the command center", () => {
  const source = consoleSource();

  for (const token of [
    ".from(\"imported_files\")",
    ".from(\"import_batches\")",
    ".from(\"import_rows\")",
    ".from(\"validation_errors\")",
    ".from(\"field_mappings\")",
    ".from(\"feedme_daily_sales\")",
    ".from(\"import_batches\").delete().eq(\"id\", batch.remoteId)",
    ".from(\"imported_files\").delete().eq(\"id\", batch.remoteFileId)",
    "deleteSupabaseErpRecord",
    "upsertSupabaseErpRecord",
    "saveLocalErpRecords(IMPORT_ROUTE",
    "logSupabaseErpRecordAction"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Import schema has one transform_rule column and import RLS tables", () => {
  const schema = schemaSource();
  const fieldMappingBlock = schema.slice(
    schema.indexOf("create table if not exists field_mappings"),
    schema.indexOf("create table if not exists validation_errors")
  );

  assert.equal((fieldMappingBlock.match(/transform_rule text/g) ?? []).length, 1);
  assert.equal(schema.includes("alter table import_batches enable row level security"), true);
  assert.equal(schema.includes("alter table import_rows enable row level security"), true);
  assert.equal(schema.includes("alter table validation_errors enable row level security"), true);
});
