import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const consoleSource = () => fs.readFileSync("components/onesystem/wiki-control-console.tsx", "utf8");
const pageSource = () => fs.readFileSync("app/(dashboard)/wiki/page.tsx", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");

test("Wiki page uses the editable business wiki control console", () => {
  const source = pageSource();

  assert.equal(source.includes("WikiControlConsole"), true);
  assert.equal(source.includes("StatusList"), false);
  assert.equal(source.includes("ontology.domains.map"), false);
  assert.equal(source.includes("systemTables.map"), false);
  assert.equal(source.includes("ErpRouteConsole"), false);
});

test("Wiki control console supports SOP, definition, workflow and table-map editing", () => {
  const source = consoleSource();

  for (const token of [
    "Business Wiki Control",
    "Wiki title",
    "Wiki type",
    "Business domain",
    "Source table",
    "Wiki status",
    "Owner role",
    "Related route",
    "Wiki summary",
    "Wiki body",
    "Create wiki record",
    "Save wiki record",
    "Wiki records list",
    "Publish",
    "Approve",
    "Archive",
    "record-list",
    "<Table"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Wiki control console links Supabase and Command Center records", () => {
  const source = consoleSource();

  for (const token of [
    ".from(\"field_mappings\")",
    ".from(\"activity_logs\")",
    ".from(\"client_settings\")",
    ".delete()",
    "deleteSupabaseErpRecord",
    "wiki_record_deleted",
    "upsertSupabaseErpRecord",
    "saveLocalErpRecords(WIKI_ROUTE",
    "logSupabaseErpRecordAction",
    "WIKI_SOURCE_TABLES"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Database types include concrete activity log table used by the wiki GUI", () => {
  const source = dbTypesSource();

  assert.equal(source.includes("export type ActivityLog"), true);
  assert.equal(source.includes("activity_logs: Table<ActivityLog>"), true);
  assert.equal(source.includes("field_mappings: Table<FieldMapping>"), true);
  assert.equal(source.includes("client_settings: Table<ClientSettings>"), true);
});
