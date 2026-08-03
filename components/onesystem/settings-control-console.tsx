"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine,
  RiDeleteBinLine,
  RiSave3Line
} from "@remixicon/react";

import { FormDialog } from "@/components/onesystem/form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { activeClient } from "@/data/onesystem";
import {
  type EditableErpRecord,
  getSupabaseSession,
  loadLocalErpRecords,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";
import type { Json } from "@/lib/db/types";

type SettingsState = {
  businessName: string;
  defaultCurrency: string;
  timezone: string;
  largeExpenseThreshold: string;
  ownerApprovalRequiredFor: string;
  enabledModules: string[];
};

type OutletRow = {
  id: string;
  name: string;
  outletType: string;
  active: boolean;
};

type CategoryRow = {
  id: string;
  name: string;
  reportingGroup: string;
};

const SETTINGS_STORAGE_KEY = "atlas-maison-settings-console";

const seedSettings: SettingsState = {
  businessName: activeClient.businessName,
  defaultCurrency: activeClient.defaultCurrency,
  timezone: activeClient.timezone,
  largeExpenseThreshold: String(activeClient.approvalRules.largeExpenseThreshold),
  ownerApprovalRequiredFor: activeClient.approvalRules.ownerApprovalRequiredFor.join(", "),
  enabledModules: activeClient.modules.filter((module) => module.enabled).map((module) => module.href)
};

const seedOutlets: OutletRow[] = activeClient.outlets.map((outlet) => ({
  id: outlet.key,
  name: outlet.name,
  outletType: outlet.type,
  active: true
}));

const seedCategories: CategoryRow[] = activeClient.productCategories.map((category) => ({
  id: category.toLowerCase().replaceAll(" ", "-"),
  name: category,
  reportingGroup: category === "Gift Box" ? "gift" : category === "Catering" ? "catering" : "bakery"
}));

const blankOutlet: OutletRow = {
  id: "",
  name: "",
  outletType: "retail",
  active: true
};

const blankCategory: CategoryRow = {
  id: "",
  name: "",
  reportingGroup: "bakery"
};

function makeLocalId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `${prefix}-${Date.now().toString(36)}`;
}

function loadLocalSettings() {
  if (typeof window === "undefined") {
    return { settings: seedSettings, outlets: seedOutlets, categories: seedCategories };
  }

  const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);

  if (!raw) {
    return { settings: seedSettings, outlets: seedOutlets, categories: seedCategories };
  }

  try {
    const parsed = JSON.parse(raw) as Partial<{
      settings: Partial<SettingsState>;
      outlets: OutletRow[];
      categories: CategoryRow[];
    }>;

    return {
      settings: { ...seedSettings, ...parsed.settings },
      outlets: Array.isArray(parsed.outlets) ? parsed.outlets : seedOutlets,
      categories: Array.isArray(parsed.categories) ? parsed.categories : seedCategories
    };
  } catch {
    return { settings: seedSettings, outlets: seedOutlets, categories: seedCategories };
  }
}

function saveLocalSettings(settings: SettingsState, outlets: OutletRow[], categories: CategoryRow[]) {
  window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ settings, outlets, categories }));
}

function approvalRulesFromSettings(settings: SettingsState) {
  return {
    largeExpenseThreshold: Number(settings.largeExpenseThreshold) || activeClient.approvalRules.largeExpenseThreshold,
    ownerApprovalRequiredFor: settings.ownerApprovalRequiredFor
      .split(",")
      .map((rule) => rule.trim())
      .filter(Boolean)
  };
}

function approvalRulesFromJson(value: Json) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return activeClient.approvalRules;
  }

  const threshold = "largeExpenseThreshold" in value ? Number(value.largeExpenseThreshold) : activeClient.approvalRules.largeExpenseThreshold;
  const rules = "ownerApprovalRequiredFor" in value && Array.isArray(value.ownerApprovalRequiredFor)
    ? value.ownerApprovalRequiredFor.map(String)
    : activeClient.approvalRules.ownerApprovalRequiredFor;

  return {
    largeExpenseThreshold: threshold || activeClient.approvalRules.largeExpenseThreshold,
    ownerApprovalRequiredFor: rules
  };
}

function settingsRecord(settings: SettingsState, outlets: OutletRow[], categories: CategoryRow[]): EditableErpRecord {
  return {
    id: "CLIENT-ATLAS",
    title: settings.businessName,
    subtitle: `${settings.defaultCurrency}, ${settings.timezone}, ${outlets.length} outlets, ${categories.length} categories`,
    status: "Active",
    owner: "Owner",
    nextAction: "Maintain ERP config",
    editableBy: "Owner",
    lockState: "Settings synced",
    amount: `${settings.enabledModules.length} modules`,
    updatedAt: new Date().toISOString(),
    source: "admin"
  };
}

export function SettingsControlConsole() {
  const [{ settings, outlets, categories }, setState] = useState({
    settings: seedSettings,
    outlets: seedOutlets,
    categories: seedCategories
  });
  const [outletDraft, setOutletDraft] = useState<OutletRow>(blankOutlet);
  const [categoryDraft, setCategoryDraft] = useState<CategoryRow>(blankCategory);
  const [outletFormOpen, setOutletFormOpen] = useState(false);
  const [categoryFormOpen, setCategoryFormOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase settings ready" : "Local settings active");

  const approvalRules = useMemo(() => approvalRulesFromSettings(settings), [settings]);

  function updateSettings(nextSettings: SettingsState, nextOutlets = outlets, nextCategories = categories) {
    setState({ settings: nextSettings, outlets: nextOutlets, categories: nextCategories });
    saveLocalSettings(nextSettings, nextOutlets, nextCategories);
    publishCommandCenterRecord(nextSettings, nextOutlets, nextCategories);
  }

  function publishCommandCenterRecord(nextSettings = settings, nextOutlets = outlets, nextCategories = categories) {
    const records = loadLocalErpRecords("/settings", []);
    const record = settingsRecord(nextSettings, nextOutlets, nextCategories);
    const merged = [record, ...records.filter((item) => item.id !== record.id)];
    saveLocalErpRecords("/settings", merged);
    return record;
  }

  async function syncSettingsRouteRecord(
    supabase: NonNullable<ReturnType<typeof createBrowserSupabaseClient>>,
    record: EditableErpRecord,
    action: string
  ) {
    const erpResult = await upsertSupabaseErpRecord(supabase, "/settings", record, [
      "client_settings",
      "outlets",
      "product_categories"
    ]);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, "/settings", action, record, [
        "client_settings",
        "outlets",
        "product_categories"
      ]);
    }

    return erpResult;
  }

  useEffect(() => {
    let active = true;
    const localState = loadLocalSettings();
    setState(localState);

    async function loadRemoteSettings() {
      const supabase = createBrowserSupabaseClient();

      if (!supabase) return;

      const session = await getSupabaseSession(supabase);

      if (!session) {
        setSyncStatus("Local settings active. Sign in for Supabase sync.");
        return;
      }

      const [settingsResult, outletsResult, categoriesResult] = await Promise.all([
        supabase.from("client_settings").select("*").eq("client_key", activeClient.key).limit(1),
        supabase.from("outlets").select("*").order("created_at", { ascending: true }),
        supabase.from("product_categories").select("*").order("name", { ascending: true })
      ]);

      if (!active) return;

      if (settingsResult.error || outletsResult.error || categoriesResult.error) {
        setSyncStatus("Local settings active. Apply Supabase schema/RLS.");
        return;
      }

      const remoteSettings = settingsResult.data?.[0];
      const remoteApprovalRules = remoteSettings ? approvalRulesFromJson(remoteSettings.approval_rules) : activeClient.approvalRules;
      const nextSettings: SettingsState = remoteSettings
        ? {
            businessName: remoteSettings.business_name,
            defaultCurrency: remoteSettings.default_currency,
            timezone: remoteSettings.timezone,
            largeExpenseThreshold: String(remoteApprovalRules.largeExpenseThreshold),
            ownerApprovalRequiredFor: remoteApprovalRules.ownerApprovalRequiredFor.join(", "),
            enabledModules: remoteSettings.enabled_modules
          }
        : settings;

      const nextOutlets = outletsResult.data?.length
        ? outletsResult.data.map((outlet) => ({
            id: outlet.id,
            name: outlet.name,
            outletType: outlet.outlet_type,
            active: outlet.active
          }))
        : outlets;

      const nextCategories = categoriesResult.data?.length
        ? categoriesResult.data.map((category) => ({
            id: category.id,
            name: category.name,
            reportingGroup: category.reporting_group
          }))
        : categories;

      setState({ settings: nextSettings, outlets: nextOutlets, categories: nextCategories });
      saveLocalSettings(nextSettings, nextOutlets, nextCategories);
      setSyncStatus("Settings loaded from Supabase");
    }

    void loadRemoteSettings();

    return () => {
      active = false;
    };
  }, []);

  async function syncSettings(nextSettings = settings, nextOutlets = outlets, nextCategories = categories) {
    saveLocalSettings(nextSettings, nextOutlets, nextCategories);
    const record = publishCommandCenterRecord(nextSettings, nextOutlets, nextCategories);

    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setSyncStatus("Saved locally. Add Supabase env to sync.");
      return;
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setSyncStatus("Saved locally. Sign in for Supabase sync.");
      return;
    }

    const rules = approvalRulesFromSettings(nextSettings);
    const { error } = await supabase.from("client_settings").upsert({
      client_key: activeClient.key,
      business_name: nextSettings.businessName,
      default_currency: nextSettings.defaultCurrency,
      timezone: nextSettings.timezone,
      enabled_modules: nextSettings.enabledModules,
      approval_rules: rules
    });

    if (error) {
      setSyncStatus("Saved locally. Supabase settings write needs schema/RLS.");
      return;
    }

    const erpResult = await syncSettingsRouteRecord(supabase, record, "settings_saved");

    setSyncStatus("Settings saved to Supabase");
  }

  async function saveOutlet() {
    const nextOutlet = {
      ...outletDraft,
      id: outletDraft.id || makeLocalId("outlet"),
      name: outletDraft.name.trim() || "New Outlet"
    };
    const nextOutlets = [nextOutlet, ...outlets.filter((outlet) => outlet.id !== nextOutlet.id)];
    setState({ settings, outlets: nextOutlets, categories });
    saveLocalSettings(settings, nextOutlets, categories);
    publishCommandCenterRecord(settings, nextOutlets, categories);
    setOutletDraft(blankOutlet);
    setOutletFormOpen(false);

    const supabase = createBrowserSupabaseClient();
    if (!supabase || !(await getSupabaseSession(supabase))) {
      setSyncStatus("Outlet saved locally. Sign in for Supabase sync.");
      return;
    }

    const payload = {
      name: nextOutlet.name,
      outlet_type: nextOutlet.outletType,
      active: nextOutlet.active
    };
    const isLocalRecord = nextOutlet.id.startsWith("outlet-") || activeClient.outlets.some((outlet) => outlet.key === nextOutlet.id);
    const result = isLocalRecord
      ? await supabase.from("outlets").insert(payload).select().single()
      : await supabase.from("outlets").update(payload).eq("id", nextOutlet.id).select().single();

    if (result.error || !result.data) {
      setSyncStatus("Outlet saved locally. Supabase outlet write pending.");
      return;
    }

    const syncedOutlet = {
      ...nextOutlet,
      id: result.data.id,
      active: result.data.active,
      name: result.data.name,
      outletType: result.data.outlet_type
    };
    const syncedOutlets = [syncedOutlet, ...nextOutlets.filter((outlet) => outlet.id !== nextOutlet.id && outlet.id !== syncedOutlet.id)];
    setState({ settings, outlets: syncedOutlets, categories });
    saveLocalSettings(settings, syncedOutlets, categories);

    const record = publishCommandCenterRecord(settings, syncedOutlets, categories);
    await syncSettingsRouteRecord(supabase, record, "settings_outlet_saved");
    setSyncStatus("Outlet saved to Supabase");
  }

  async function deleteOutlet(outletId: string) {
    const outlet = outlets.find((item) => item.id === outletId);
    if (!(await confirmDestructiveAction({ itemName: outlet?.name ? `outlet ${outlet.name}` : "this outlet" }))) return;

    const nextOutlets = outlets.filter((outlet) => outlet.id !== outletId);
    setState({ settings, outlets: nextOutlets, categories });
    saveLocalSettings(settings, nextOutlets, categories);
    publishCommandCenterRecord(settings, nextOutlets, categories);

    const supabase = createBrowserSupabaseClient();
    if (!supabase || !(await getSupabaseSession(supabase)) || outletId.startsWith("outlet-")) {
      setSyncStatus("Outlet removed locally.");
      return;
    }

    const { error } = await supabase.from("outlets").delete().eq("id", outletId);

    if (error) {
      setSyncStatus("Outlet removed locally. Supabase delete pending.");
      return;
    }

    const record = publishCommandCenterRecord(settings, nextOutlets, categories);
    await syncSettingsRouteRecord(supabase, record, "settings_outlet_deleted");
    setSyncStatus("Outlet deleted from Supabase");
  }

  async function saveCategory() {
    const nextCategory = {
      ...categoryDraft,
      id: categoryDraft.id || makeLocalId("category"),
      name: categoryDraft.name.trim() || "New Category"
    };
    const nextCategories = [nextCategory, ...categories.filter((category) => category.id !== nextCategory.id)];
    setState({ settings, outlets, categories: nextCategories });
    saveLocalSettings(settings, outlets, nextCategories);
    publishCommandCenterRecord(settings, outlets, nextCategories);
    setCategoryDraft(blankCategory);
    setCategoryFormOpen(false);

    const supabase = createBrowserSupabaseClient();
    if (!supabase || !(await getSupabaseSession(supabase))) {
      setSyncStatus("Category saved locally. Sign in for Supabase sync.");
      return;
    }

    const payload = {
      name: nextCategory.name,
      reporting_group: nextCategory.reportingGroup
    };
    const isLocalRecord = nextCategory.id.startsWith("category-") || seedCategories.some((category) => category.id === nextCategory.id);
    const result = isLocalRecord
      ? await supabase.from("product_categories").insert(payload).select().single()
      : await supabase.from("product_categories").update(payload).eq("id", nextCategory.id).select().single();

    if (result.error || !result.data) {
      setSyncStatus("Category saved locally. Supabase category write pending.");
      return;
    }

    const syncedCategory = {
      ...nextCategory,
      id: result.data.id,
      name: result.data.name,
      reportingGroup: result.data.reporting_group
    };
    const syncedCategories = [syncedCategory, ...nextCategories.filter((category) => category.id !== nextCategory.id && category.id !== syncedCategory.id)];
    setState({ settings, outlets, categories: syncedCategories });
    saveLocalSettings(settings, outlets, syncedCategories);

    const record = publishCommandCenterRecord(settings, outlets, syncedCategories);
    await syncSettingsRouteRecord(supabase, record, "settings_category_saved");
    setSyncStatus("Category saved to Supabase");
  }

  async function deleteCategory(categoryId: string) {
    const category = categories.find((item) => item.id === categoryId);
    if (!(await confirmDestructiveAction({ itemName: category?.name ? `category ${category.name}` : "this category" }))) return;

    const nextCategories = categories.filter((category) => category.id !== categoryId);
    setState({ settings, outlets, categories: nextCategories });
    saveLocalSettings(settings, outlets, nextCategories);
    publishCommandCenterRecord(settings, outlets, nextCategories);

    const supabase = createBrowserSupabaseClient();
    if (!supabase || !(await getSupabaseSession(supabase)) || categoryId.startsWith("category-")) {
      setSyncStatus("Category removed locally.");
      return;
    }

    const { error } = await supabase.from("product_categories").delete().eq("id", categoryId);

    if (error) {
      setSyncStatus("Category removed locally. Supabase delete pending.");
      return;
    }

    const record = publishCommandCenterRecord(settings, outlets, nextCategories);
    await syncSettingsRouteRecord(supabase, record, "settings_category_deleted");
    setSyncStatus("Category deleted from Supabase");
  }

  function toggleModule(href: string) {
    const enabledModules = settings.enabledModules.includes(href)
      ? settings.enabledModules.filter((moduleHref) => moduleHref !== href)
      : [...settings.enabledModules, href];
    updateSettings({ ...settings, enabledModules });
  }

  function openOutletForm() {
    setOutletDraft(blankOutlet);
    setOutletFormOpen(true);
  }

  function editOutlet(outlet: OutletRow) {
    setOutletDraft(outlet);
    setOutletFormOpen(true);
  }

  function closeOutletForm() {
    setOutletFormOpen(false);
    setOutletDraft(blankOutlet);
  }

  function openCategoryForm() {
    setCategoryDraft(blankCategory);
    setCategoryFormOpen(true);
  }

  function editCategory(category: CategoryRow) {
    setCategoryDraft(category);
    setCategoryFormOpen(true);
  }

  function closeCategoryForm() {
    setCategoryFormOpen(false);
    setCategoryDraft(blankCategory);
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="settings-control-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>Settings Control Console</CardTitle>
            <CardDescription>
              Edit the client profile, modules, outlets, categories and owner approval rules from the GUI.
            </CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Input
            aria-label="Business name"
            onChange={(event) => updateSettings({ ...settings, businessName: event.target.value })}
            placeholder="Business name"
            value={settings.businessName}
          />
          <Input
            aria-label="Currency"
            onChange={(event) => updateSettings({ ...settings, defaultCurrency: event.target.value })}
            placeholder="Currency"
            value={settings.defaultCurrency}
          />
          <Input
            aria-label="Timezone"
            onChange={(event) => updateSettings({ ...settings, timezone: event.target.value })}
            placeholder="Timezone"
            value={settings.timezone}
          />
          <Input
            aria-label="Large expense threshold"
            onChange={(event) => updateSettings({ ...settings, largeExpenseThreshold: event.target.value })}
            placeholder="Large expense threshold"
            type="number"
            value={settings.largeExpenseThreshold}
          />
          <Input
            aria-label="Owner approval rules"
            className="md:col-span-2 xl:col-span-3"
            onChange={(event) => updateSettings({ ...settings, ownerApprovalRequiredFor: event.target.value })}
            placeholder="Owner approval rules"
            value={settings.ownerApprovalRequiredFor}
          />
          <Button className="gap-2" onClick={() => void syncSettings()} type="button">
            <RiSave3Line className="size-4" />
            Save settings
          </Button>
        </section>

        <section className="grid gap-3">
          <div>
            <h3 className="font-semibold">Module Toggles</h3>
            <p className="text-sm text-muted-foreground">Saved into client settings as enabled module routes.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {activeClient.modules.map((module) => (
              <label className="flex items-center gap-3 rounded-2xl bg-muted/50 p-3 text-sm" key={module.href}>
                <Checkbox
                  checked={settings.enabledModules.includes(module.href)}
                  onCheckedChange={() => toggleModule(module.href)}
                />
                <span className="font-medium">{module.label}</span>
                <span className="ml-auto text-xs text-muted-foreground">{module.href}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="grid gap-4 xl:grid-cols-2">
          <div className="grid gap-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-semibold">Outlets</h3>
                <p className="text-sm text-muted-foreground">Feeds imports, sales, stock counts and operation routing.</p>
              </div>
              <Button className="gap-2" onClick={openOutletForm} type="button">
                <RiAddLine className="size-4" />
                Add outlet
              </Button>
            </div>
            <FormDialog
              badge={outletDraft.id ? "Edit outlet" : "Add outlet"}
              closeLabel="Close outlet form"
              description="Create or update outlet records used by imports, stock, operations and reporting."
              onClose={closeOutletForm}
              open={outletFormOpen}
              title={outletDraft.id ? "Edit Outlet" : "Add Outlet"}
              widthClassName="max-w-2xl"
            >
              <section className="grid gap-3 rounded-2xl border bg-background p-4 sm:grid-cols-[1fr_130px]">
                <Input
                  aria-label="Outlet name"
                  onChange={(event) => setOutletDraft({ ...outletDraft, name: event.target.value })}
                  placeholder="Outlet name"
                  value={outletDraft.name}
                />
                <select
                  aria-label="Outlet type"
                  className="h-9 rounded-4xl border border-input bg-background px-3 text-sm"
                  onChange={(event) => setOutletDraft({ ...outletDraft, outletType: event.target.value })}
                  value={outletDraft.outletType}
                >
                  <option value="main">main</option>
                  <option value="kiosk">kiosk</option>
                  <option value="retail">retail</option>
                </select>
                <div className="flex flex-wrap gap-2 sm:col-span-2">
                  <Button className="gap-2" onClick={() => void saveOutlet()} type="button">
                    <RiAddLine className="size-4" />
                    Save outlet
                  </Button>
                  <Button onClick={closeOutletForm} type="button" variant="outline">Cancel</Button>
                </div>
              </section>
            </FormDialog>

            <div className="grid gap-2 md:hidden">
              {outlets.map((outlet) => (
                <div className="rounded-2xl border bg-background p-4" key={outlet.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium">{outlet.name}</div>
                      <p className="text-xs text-muted-foreground">{outlet.id}</p>
                    </div>
                    <Badge>{outlet.outletType}</Badge>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Button onClick={() => editOutlet(outlet)} size="sm" type="button" variant="outline">Edit</Button>
                    <Button className="text-destructive" onClick={() => void deleteOutlet(outlet.id)} size="sm" type="button" variant="outline">
                      <RiDeleteBinLine className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden rounded-2xl border bg-background md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Outlet</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Active</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {outlets.map((outlet) => (
                    <TableRow key={outlet.id}>
                      <TableCell className="font-medium">{outlet.name}</TableCell>
                      <TableCell>{outlet.outletType}</TableCell>
                      <TableCell>{outlet.active ? "Yes" : "No"}</TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <Button onClick={() => editOutlet(outlet)} size="sm" type="button" variant="outline">Edit</Button>
                          <Button className="text-destructive" onClick={() => void deleteOutlet(outlet.id)} size="sm" type="button" variant="outline">
                            <RiDeleteBinLine className="size-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          <div className="grid gap-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-semibold">Product Categories</h3>
                <p className="text-sm text-muted-foreground">Used by products, production, reporting and import mapping.</p>
              </div>
              <Button className="gap-2" onClick={openCategoryForm} type="button">
                <RiAddLine className="size-4" />
                Add category
              </Button>
            </div>
            <FormDialog
              badge={categoryDraft.id ? "Edit category" : "Add category"}
              closeLabel="Close category form"
              description="Create or update product categories used by products, production, reporting and import mapping."
              onClose={closeCategoryForm}
              open={categoryFormOpen}
              title={categoryDraft.id ? "Edit Category" : "Add Category"}
              widthClassName="max-w-2xl"
            >
              <section className="grid gap-3 rounded-2xl border bg-background p-4 sm:grid-cols-[1fr_150px]">
                <Input
                  aria-label="Category name"
                  onChange={(event) => setCategoryDraft({ ...categoryDraft, name: event.target.value })}
                  placeholder="Category name"
                  value={categoryDraft.name}
                />
                <Input
                  aria-label="Reporting group"
                  onChange={(event) => setCategoryDraft({ ...categoryDraft, reportingGroup: event.target.value })}
                  placeholder="Reporting group"
                  value={categoryDraft.reportingGroup}
                />
                <div className="flex flex-wrap gap-2 sm:col-span-2">
                  <Button className="gap-2" onClick={() => void saveCategory()} type="button">
                    <RiAddLine className="size-4" />
                    Save category
                  </Button>
                  <Button onClick={closeCategoryForm} type="button" variant="outline">Cancel</Button>
                </div>
              </section>
            </FormDialog>

            <div className="grid gap-2 md:hidden">
              {categories.map((category) => (
                <div className="rounded-2xl border bg-background p-4" key={category.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium">{category.name}</div>
                      <p className="text-xs text-muted-foreground">{category.id}</p>
                    </div>
                    <Badge>{category.reportingGroup}</Badge>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Button onClick={() => editCategory(category)} size="sm" type="button" variant="outline">Edit</Button>
                    <Button className="text-destructive" onClick={() => void deleteCategory(category.id)} size="sm" type="button" variant="outline">
                      <RiDeleteBinLine className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden rounded-2xl border bg-background md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Category</TableHead>
                    <TableHead>Reporting Group</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {categories.map((category) => (
                    <TableRow key={category.id}>
                      <TableCell className="font-medium">{category.name}</TableCell>
                      <TableCell>{category.reportingGroup}</TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <Button onClick={() => editCategory(category)} size="sm" type="button" variant="outline">Edit</Button>
                          <Button className="text-destructive" onClick={() => void deleteCategory(category.id)} size="sm" type="button" variant="outline">
                            <RiDeleteBinLine className="size-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </section>

        <section className="grid gap-3 rounded-2xl bg-muted/50 p-4 md:grid-cols-3">
          <div>
            <p className="text-sm text-muted-foreground">Large Expense Approval</p>
            <p className="text-2xl font-semibold">RM {approvalRules.largeExpenseThreshold}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Owner Rules</p>
            <p className="text-2xl font-semibold">{approvalRules.ownerApprovalRequiredFor.length}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Enabled Modules</p>
            <p className="text-2xl font-semibold">{settings.enabledModules.length}</p>
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
