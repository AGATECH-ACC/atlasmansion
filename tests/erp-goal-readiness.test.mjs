import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(path, "utf8");

const routePages = [
  { route: "/sales", page: "app/(dashboard)/sales/page.tsx", console: "components/onesystem/daily-sales-input-console.tsx" },
  { route: "/catering", page: "app/(dashboard)/catering/page.tsx", console: "components/onesystem/sales-pipeline-console.tsx" },
  { route: "/catering/[jobRef]", page: "app/(dashboard)/catering/[jobRef]/page.tsx", console: "components/onesystem/catering-job-detail-console.tsx", erpRoute: "/catering" },
  { route: "/operations", page: "app/(dashboard)/operations/page.tsx", console: "components/onesystem/operations-control-console.tsx" },
  { route: "/inventory", page: "app/(dashboard)/inventory/page.tsx", console: "components/onesystem/inventory-control-console.tsx" },
  { route: "/finance", page: "app/(dashboard)/finance/page.tsx", console: "components/onesystem/finance-control-console.tsx" },
  { route: "/finance/expenses", page: "app/(dashboard)/finance/expenses/page.tsx", console: "components/onesystem/expense-control-console.tsx" },
  { route: "/supplier", page: "app/(dashboard)/supplier/page.tsx", console: "components/onesystem/supplier-control-console.tsx" },
  { route: "/finance/month-close", page: "app/(dashboard)/finance/month-close/page.tsx", console: "components/onesystem/finance-report-console.tsx" },
  { route: "/documents", page: "app/(dashboard)/documents/page.tsx", console: "components/onesystem/documents-control-console.tsx" },
  { route: "/marketing", page: "app/(dashboard)/marketing/page.tsx", console: "components/onesystem/marketing-control-console.tsx" },
  { route: "/hr", page: "app/(dashboard)/hr/page.tsx", console: "components/onesystem/hr-control-console.tsx" },
  { route: "/wiki", page: "app/(dashboard)/wiki/page.tsx", console: "components/onesystem/wiki-control-console.tsx" },
  { route: "/settings", page: "app/(dashboard)/settings/page.tsx", console: "components/onesystem/settings-control-console.tsx" }
];

const primaryConsoles = [...new Set(routePages.map((entry) => entry.console))];
const businessConsoles = primaryConsoles;

test("every ERP dashboard work surface omits the removed shared work console", () => {
  for (const entry of routePages) {
    const source = read(entry.page);

    assert.match(source, /OneSystemShell/, `${entry.route} should render in the ERP shell`);
    assert.doesNotMatch(source, /ErpRouteConsole/, `${entry.route} should not mount the removed route work console`);
  }

  assert.match(read("app/(dashboard)/page.tsx"), /redirect\("\/company-dashboard"\)/, "/ should open Company Dashboard");
  assert.match(read("app/(dashboard)/overview/page.tsx"), /export \{ default \} from "\.\.\/page"/, "/overview should reuse the Company Dashboard redirect");
  assert.equal(existsSync("components/onesystem/command-center-control-console.tsx"), false, "the removed Owner cockpit console should not remain");
  assert.doesNotMatch(read("data/erp-routes.ts"), /"\/": \{/);
});

test("legacy Phase 1 admin surface is retired into the live ERP dashboard", () => {
  const adminPage = read("app/(dashboard)/admin/page.tsx");
  const routeDefinitions = read("data/erp-routes.ts");

  assert.match(adminPage, /redirect\("\/company-dashboard"\)/);
  assert.doesNotMatch(adminPage, /Phase1AdminConsole|OneSystemShell/);
  assert.doesNotMatch(routeDefinitions, /"\/admin": \{/);
});

test("route-record UI artifacts stay removed while live Supabase persistence exists", () => {
  const routeDefinitions = read("data/erp-routes.ts");
  const schema = read("supabase/schema.sql");
  const dbTypes = read("lib/db/types.ts");
  const store = read("lib/onesystem/erp-record-store.ts");

  for (const entry of routePages) {
    if (entry.route === "/catering/[jobRef]") continue;

    assert.match(routeDefinitions, new RegExp(`"${entry.route.replaceAll("/", "\\/")}": \\{`), `${entry.route} needs a route definition`);
  }

  assert.equal(existsSync("components/onesystem/erp-route-console.tsx"), false);
  assert.equal(existsSync("components/onesystem/erp-record-data-table.tsx"), false);
  assert.equal(existsSync("components/onesystem/erp-command-center-hub.tsx"), false);
  assert.match(schema, /create table if not exists erp_route_records/);
  assert.match(schema, /alter table erp_route_records enable row level security/);
  assert.match(schema, /grant select, insert, update, delete on all tables in schema atlas to authenticated/);
  assert.match(schema, /from pg_tables\s+where schemaname = 'atlas'/);
  assert.match(schema, /alter table atlas\.%I enable row level security/);
  assert.match(schema, /create policy authenticated_select on atlas\.%I for select to authenticated using \(true\)/);
  assert.match(schema, /create policy authenticated_insert on atlas\.%I for insert to authenticated with check \(true\)/);
  assert.match(schema, /create policy authenticated_update on atlas\.%I for update to authenticated using \(true\) with check \(true\)/);
  assert.match(schema, /create policy authenticated_delete on atlas\.%I for delete to authenticated using \(true\)/);
  assert.match(dbTypes, /ErpRouteRecordRow/);
  assert.match(store, /\.from\("erp_route_records"\)/);
  assert.match(store, /upsert\(payload, \{ onConflict: "route,record_key" \}\)/);
  assert.match(store, /delete\(\)/);
});

test("primary ERP consoles expose real GUI controls instead of read-only cards", () => {
  for (const consolePath of primaryConsoles) {
    const source = read(consolePath);

    assert.match(source, /(Input|Textarea|select|NativeSelect)/, `${consolePath} should have form inputs`);
    assert.match(source, /Button/, `${consolePath} should have action buttons`);

    if (consolePath.endsWith("finance-report-console.tsx")) {
      assert.match(source, /loadFinanceDataset/);
      assert.match(source, /saveClose/);
      assert.match(source, /saveRule/);
    } else if (consolePath.endsWith("daily-sales-input-console.tsx")) {
      assert.match(source, /\.from\("feedme_daily_sales"\)/, `${consolePath} should persist live Supabase edits`);
      assert.match(source, /\.(insert|upsert)\(/, `${consolePath} should create live Supabase records`);
      assert.match(source, /\.update\(/, `${consolePath} should update live Supabase records`);
      assert.match(source, /\.delete\(\)/, `${consolePath} should delete live Supabase records`);
      assert.doesNotMatch(source, /localStorage|saveLocal/, `${consolePath} should not persist Sales data in the browser`);
    } else {
      assert.match(source, /(saveLocal|saveLocalErpRecords|publish.*Route|savePhase1Records)/, `${consolePath} should persist GUI edits`);
    }
  }

  for (const consolePath of businessConsoles) {
    const source = read(consolePath);

    assert.match(source, /Table|Monthly comparison & source transactions/, `${consolePath} should have a tabular/listing surface`);
  }
});

test("primary ERP consoles are responsive with mobile cards and desktop tables where they own a listing", () => {
  for (const consolePath of businessConsoles) {
    const source = read(consolePath);

    const usesSharedRecords = source.includes("record-list") && source.includes("<Table");
    const usesDedicatedCards = /(md|xl):hidden/.test(source) && /(md|xl):block/.test(source);
    assert.ok(usesSharedRecords || usesDedicatedCards || (source.includes("P&L preview") && source.includes("grid-cols-2") && source.includes("min-h-11")), `${consolePath} needs a responsive record view`);
  }
});

test("business modules no longer require the removed route-record backend", () => {
  for (const consolePath of businessConsoles) {
    const source = read(consolePath);

    assert.match(source, /createBrowserSupabaseClient/, `${consolePath} should create a browser Supabase client`);
    assert.doesNotMatch(source, /ErpRouteConsole|ErpCommandCenterHub/, `${consolePath} should not mount removed shared route-record UI`);
  }
});

test("all delete controls require a caution confirmation before mutating records", () => {
  const deleteConsoles = primaryConsoles.filter((consolePath) => read(consolePath).includes("RiDeleteBinLine"));
  const helper = read("lib/onesystem/delete-confirmation.tsx");
  const shell = read("components/onesystem/app-shell.tsx");

  assert.match(shell, /DeleteConfirmationHost/);
  assert.match(helper, /role="dialog"/);
  assert.match(helper, /variant="destructive"/);
  assert.match(helper, /Caution/);

  for (const consolePath of deleteConsoles) {
    const source = read(consolePath);

    assert.match(source, /confirmDestructiveAction/, `${consolePath} should import the delete confirmation helper`);
    assert.match(source, /confirmDestructiveAction\(/, `${consolePath} should confirm before delete/archive actions`);
  }
});
