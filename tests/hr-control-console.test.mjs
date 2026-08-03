import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const pageSource = () => fs.readFileSync("app/(dashboard)/hr/page.tsx", "utf8");
const consoleSource = () => fs.readFileSync("components/onesystem/hr-control-console.tsx", "utf8");
const dbTypesSource = () => fs.readFileSync("lib/db/types.ts", "utf8");

test("HR page uses the editable HR control console", () => {
  const source = pageSource();

  assert.equal(source.includes("HrControlConsole"), true);
  assert.equal(source.includes("roles.map"), false);
  assert.equal(source.includes("shiftRows.map"), false);
  assert.equal(source.includes("ErpRouteConsole"), false);
});

test("HR control console supports staff, role, outlet and shift editing", () => {
  const source = consoleSource();

  for (const token of [
    "HR Access Control",
    "Staff name",
    "Role",
    "Employment status",
    "Outlet access",
    "Shift date",
    "Shift name",
    "Shift status",
    "Create staff",
    "Save staff",
    "Staff access list",
    "Active",
    "Disable",
    "md:hidden",
    "md:block"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("HR control console links to Supabase and Command Center records", () => {
  const source = consoleSource();

  for (const token of [
    ".from(\"staff_members\")",
    ".from(\"outlets\")",
    ".from(\"outlet_shifts\")",
    ".delete()",
    "deleteSupabaseErpRecord",
    "hr_record_deleted",
    "Live HR roster loaded from Supabase",
    "upsertSupabaseErpRecord",
    "saveLocalErpRecords(HR_ROUTE",
    "logSupabaseErpRecordAction",
    "HR_SOURCE_TABLES"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  assert.equal(source.includes(".from(\"profiles\").update"), false);
  assert.equal(source.includes(".from(\"staff_outlet_access\")"), false);
});

test("HR control console does not accept local-only staff mutations after Supabase failures", () => {
  const source = consoleSource();

  for (const token of [
    "HR record not saved. Add Supabase env to sync.",
    "HR record not saved. Sign in for Supabase sync.",
    "HR record not saved. Supabase staff_members write failed:",
    "HR record not saved. Supabase outlet_shifts write failed:",
    "Saving HR record to Supabase...",
    "Saving staff status to Supabase...",
    "Staff record not deleted. Sign in for Supabase delete.",
    "Staff record not deleted. Supabase staff_members delete failed:",
    "Deleting staff record from Supabase...",
    "const result = await syncStaff(record, nextRows);",
    "if (!result.ok) {",
    "const result = await syncDeleteStaff(record, nextRows);"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  for (const token of [
    "HR record saved locally. Supabase staff_members write pending.",
    "Staff record removed locally. Supabase staff_members delete pending.",
    "Staff marked active locally.",
    "Staff deactivated locally."
  ]) {
    assert.equal(source.includes(token), false, `${token} should be removed`);
  }
});

test("Database types include concrete HR profile access and shift tables", () => {
  const source = dbTypesSource();

  for (const token of [
    "export type StaffMember",
    "export type StaffOutletAccess",
    "export type OutletShift",
    "profiles: Table<Profile>",
    "staff_members: Table<StaffMember>",
    "staff_outlet_access: Table<StaffOutletAccess>",
    "outlet_shifts: Table<OutletShift>"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});
