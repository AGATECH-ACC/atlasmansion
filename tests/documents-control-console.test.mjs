import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const consoleSource = () => fs.readFileSync("components/onesystem/documents-control-console.tsx", "utf8");
const pageSource = () => fs.readFileSync("app/(dashboard)/documents/page.tsx", "utf8");
const schemaSource = () => fs.readFileSync("supabase/schema.sql", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");

test("Documents page uses the editable document control console", () => {
  const source = pageSource();

  assert.equal(source.includes("DocumentsControlConsole"), true);
  assert.equal(source.includes("documents.map"), false);
  assert.equal(source.includes("ErpRouteConsole"), false);
});

test("Document control console supports real file entry and responsive register views", () => {
  const source = consoleSource();

  for (const token of [
    "Document Control Console",
    "Document file name",
    "Upload real file",
    "Save document",
    "Document Register",
    "Search documents",
    "Delete",
    "md:hidden",
    "md:block"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Document control console links Supabase Storage, attachments, and Command Center records", () => {
  const source = consoleSource();

  for (const token of [
    "DOCUMENT_BUCKET = \"erp-documents\"",
    ".storage",
    ".from(DOCUMENT_BUCKET)",
    ".from(\"attachments\")",
    ".delete()",
    "document_deleted",
    "upsertSupabaseErpRecord",
    "saveLocalErpRecords(\"/documents\"",
    "logSupabaseErpRecordAction"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Supabase schema and app types include the document bucket and attachments register", () => {
  const schema = schemaSource();
  const dbTypes = dbTypesSource();

  for (const token of [
    "create table if not exists attachments",
    "owner_record_key text not null default ''",
    "insert into storage.buckets",
    "'erp-documents'",
    "create policy erp_documents_authenticated_insert",
    "create policy erp_documents_authenticated_delete"
  ]) {
    assert.equal(schema.includes(token), true, `${token} should be present in schema`);
  }

  assert.equal(dbTypes.includes("export type Attachment"), true);
  assert.equal(dbTypes.includes("attachments: Table<Attachment>"), true);
});
