import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const consoleSource = () => fs.readFileSync("components/onesystem/marketing-control-console.tsx", "utf8");
const pageSource = () => fs.readFileSync("app/(dashboard)/marketing/page.tsx", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");

test("Marketing page uses the editable marketing control console", () => {
  const source = pageSource();

  assert.equal(source.includes("MarketingControlConsole"), true);
  assert.equal(source.includes("campaigns.map"), false);
  assert.equal(source.includes("StatusList"), false);
  assert.equal(source.includes("ErpRouteConsole"), false);
});

test("Marketing control console supports campaign, segment, promotion and activity editing", () => {
  const source = consoleSource();

  for (const token of [
    "Marketing Campaign Control",
    "Campaign reference",
    "Campaign name",
    "Customer segment",
    "Marketing channel",
    "Promotion name",
    "Approval status",
    "Channel status",
    "Activity type",
    "Create campaign",
    "Save campaign",
    "Campaign list",
    "Approve",
    "Pause",
    "Complete",
    "record-list",
    "<Table"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Marketing control console links Supabase tables and Command Center records", () => {
  const source = consoleSource();

  for (const token of [
    ".from(\"customer_segments\")",
    ".from(\"campaigns\")",
    ".from(\"campaign_channels\")",
    ".from(\"promotions\")",
    ".from(\"campaign_activities\")",
    ".delete()",
    "deleteSupabaseErpRecord",
    "marketing_campaign_deleted",
    "upsertSupabaseErpRecord",
    "saveLocalErpRecords(MARKETING_ROUTE",
    "logSupabaseErpRecordAction",
    "MARKETING_SOURCE_TABLES"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Database types include concrete marketing tables used by the GUI", () => {
  const source = dbTypesSource();

  for (const token of [
    "export type CustomerSegment",
    "export type Campaign",
    "export type CampaignChannel",
    "export type Promotion",
    "export type CampaignActivity",
    "customer_segments: Table<CustomerSegment>",
    "campaigns: Table<Campaign>",
    "campaign_channels: Table<CampaignChannel>",
    "promotions: Table<Promotion>",
    "campaign_activities: Table<CampaignActivity>"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});
