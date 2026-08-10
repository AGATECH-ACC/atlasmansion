import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const shellSource = () => fs.readFileSync("components/onesystem/app-shell.tsx", "utf8");

test("OneSystemShell uses the shadcn dashboard sidebar primitives", () => {
  const source = shellSource();

  for (const token of [
    "SidebarProvider",
    "Sidebar",
    "SidebarInset",
    "SidebarTrigger",
    "SidebarMenuSub",
    "SidebarRail"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be used by the portal shell`);
  }

  assert.equal(source.includes("@/components/ui/sidebar"), true);
});

test("Every sidebar tab has a nested module list", () => {
  const source = shellSource();

	for (const childLabel of [
	  "Company Dashboard",
	  "Daily Sales",
	  "Customer Directory",
	  "Menu & Products",
	  "Catering Orders",
    "Production board",
    "Finance dashboard",
    "Expenses",
    "Supplier Management",
    "Month close",
    "Campaigns",
    "Team access",
    "Document register",
    "Business wiki",
    "Client profile"
  ]) {
    assert.equal(source.includes(childLabel), true, `${childLabel} should appear in the sidebar child map`);
  }
});

test("Command Center exposes Company Dashboard without the removed Owner cockpit", () => {
  const source = shellSource();

  assert.ok(source.includes("Company Dashboard"), "Company Dashboard should be in the Command Center child list");
  assert.equal(source.includes("Owner cockpit"), false, "Owner cockpit should be removed from the sidebar");
  assert.equal(source.includes('href: "/company-dashboard", label: "Company Dashboard"'), true);
  assert.equal(source.includes('href="/company-dashboard"'), true, "the brand link should open Company Dashboard");
  assert.equal(source.includes('const children = moduleChildren[itemHref] ?? []'), true);
  assert.equal(source.includes("children.some((child) => isActiveChildItem(child.href, activeHref))"), true);
});


test("Sidebar module lists can be collapsed and expanded", () => {
  const source = shellSource();

  assert.equal(source.includes("<details"), true, "module rows should use native disclosure controls");
  assert.equal(source.includes("<summary"), true, "module rows should expose a toggle header");
  assert.equal(source.includes("group-open/module:rotate-90"), true, "toggle chevron should indicate expanded state");
});

test("Sidebar footer identifies AGA OneSystem support and the current package version", () => {
  const source = shellSource();

  assert.equal(source.includes("{activeClient.platformName} support"), true);
  assert.equal(source.includes("Version control"), true);
  assert.equal(source.includes("v{packageInfo.version}"), true);
});

test("Sidebar removes shortcut children that jump into unrelated pages", () => {
  const source = shellSource();

  for (const shortcutLabel of [
    "Input cleanup",
    "Expense capture",
    "Catering CRM",
    "Invoices & docs",
    "Receivables",
    "Inventory",
    "Delivery proof",
    "Wastage cost",
    "Receipt files",
    "Segments",
    "Corporate offers",
    "Creative files",
    "Admin controls",
    "Roles & permissions",
    "Staff records",
    "SOP documents",
    "System definitions",
    "Phase 1 notes",
    "Quotation PDFs",
    "Import files",
    "Approval rules",
    "Ontology",
    "Admin cockpit"
  ]) {
    assert.equal(source.includes(`label: "${shortcutLabel}"`), false, `${shortcutLabel} should not be a sidebar shortcut`);
  }

  assert.equal(source.includes("target=\"_blank\""), false);
  assert.equal(source.includes("window.open"), false);
  assert.equal(source.includes("href={child.href}"), true);
});

test("Generated shadcn dashboard demo files are removed from the app surface", () => {
  for (const filePath of [
    "app/dashboard/page.tsx",
    "app/dashboard/data.json",
    "components/app-sidebar.tsx",
    "components/chart-area-interactive.tsx",
    "components/data-table.tsx",
    "components/nav-documents.tsx",
    "components/nav-main.tsx",
    "components/nav-secondary.tsx",
    "components/nav-user.tsx",
    "components/section-cards.tsx",
    "components/site-header.tsx"
  ]) {
    assert.equal(fs.existsSync(filePath), false, `${filePath} should not remain as demo scaffolding`);
  }
});
