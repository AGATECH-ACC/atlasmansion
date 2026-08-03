import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const consoleSource = readFileSync("components/onesystem/command-center-control-console.tsx", "utf8");
const pageSource = readFileSync("app/(dashboard)/page.tsx", "utf8");

test("root command center page uses editable command console without shared work consoles", () => {
  assert.match(pageSource, /CommandCenterControlConsole/);
  assert.doesNotMatch(pageSource, /ErpRouteConsole/);
  assert.doesNotMatch(pageSource, /ErpCommandCenterHub/);
  assert.doesNotMatch(pageSource, /quickActions/);
  assert.doesNotMatch(pageSource, /Owner Alerts/);
  assert.doesNotMatch(pageSource, /StatusList/);
});

test("command center console exposes create, edit, status, and desktop/mobile list controls", () => {
  [
    "Command Center Control",
    "Command title",
    "Command category",
    "Command route",
    "Command severity",
    "Command status",
    "Command owner",
    "Command amount",
    "Command next action",
    "Command detail",
    "Create command",
    "Save command",
    "Command Queue List",
    "Search command center",
    "Ack",
    "Escalate",
    "Resolve",
    "Delete",
    "md:hidden",
    "md:block"
  ].forEach((token) => assert.match(consoleSource, new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))));
});

test("command center console publishes to local route table and Supabase route records", () => {
  [
    "loadSupabaseRouteRecords",
    "upsertSupabaseErpRecord",
    "deleteSupabaseErpRecord",
    "saveLocalErpRecords(COMMAND_ROUTE",
    "logSupabaseErpRecordAction",
    "COMMAND_SOURCE_TABLES",
    "createBrowserSupabaseClient"
  ].forEach((token) => assert.match(consoleSource, new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))));
});
