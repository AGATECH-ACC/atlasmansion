import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const crmPageSource = () => fs.readFileSync("app/(dashboard)/crm/page.tsx", "utf8");
const crmConsoleSource = () => fs.readFileSync("components/onesystem/people-crm-console.tsx", "utf8");
const peopleCrmSource = () => fs.readFileSync("lib/onesystem/people-crm.ts", "utf8");
const routeSource = () => fs.readFileSync("data/erp-routes.ts", "utf8");

test("People CRM route renders the source-backed CRM console", () => {
  const source = crmPageSource();

  assert.equal(source.includes("PeopleCrmConsole"), true);
  assert.equal(source.includes('activeHref="/crm"'), true);
  assert.equal(source.includes("Create and maintain the people"), true);
});

test("People CRM console creates, edits, deletes and syncs clients", () => {
  const source = crmConsoleSource();

  for (const token of [
    "People CRM",
    "People listing",
    "Create person",
    "Save person",
    "CRM phone country code",
    "Malaysia +60",
    "Singapore +65",
    "Lead source",
    "WhatsApp",
    "Catering jobs can only be created from one of these CRM records.",
    "Saved records",
    "recordStatusLabel",
    "Client record",
    "Local draft",
    ".from(\"clients\").select(\"*\").order(\"created_at\"",
    ".from(\"clients\").insert(payload).select().single()",
    ".from(\"clients\").update(payload).eq(\"id\", draft.remoteId).select().single()",
    ".from(\"clients\").delete().eq(\"id\", person.remoteId)",
    "upsertSupabaseErpRecord",
    "logSupabaseErpRecordAction",
    "CRM_SOURCE_TABLES"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  assert.equal(source.includes("Supabase client"), false, "database client wording should not be shown in People CRM");
});

test("Shared People CRM helpers seed local clients and detect Supabase ids", () => {
  const source = peopleCrmSource();

  for (const token of [
    "PEOPLE_CRM_STORAGE_KEY",
    "seedPeopleCrm",
    "clientToPeopleCrmPerson",
    "isRemotePeopleCrmId",
    "personDisplayName",
    "remoteId: String(client.id)"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("ERP route metadata includes People CRM under the sales workflow", () => {
  const source = routeSource();

  for (const token of [
    '"/crm"',
    "People CRM",
    "Create CRM person",
    "Select person in catering",
    "Create quotation",
    "Catering jobs must reference an existing CRM client."
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});
