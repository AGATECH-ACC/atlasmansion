"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RiArchiveLine,
  RiBookOpenLine,
  RiCheckboxCircleLine,
  RiDeleteBinLine,
  RiEditLine,
  RiSave3Line
} from "@remixicon/react";

import { MetricCard } from "@/components/onesystem/app-shell";
import { FormDialog } from "@/components/onesystem/form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { activeClient, systemTables } from "@/data/onesystem";
import {
  deleteSupabaseErpRecord,
  type EditableErpRecord,
  getSupabaseSession,
  loadLocalErpRecords,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";

type WikiKind = "SOP" | "Definition" | "Workflow Rule" | "Table Map" | "System Note";
type WikiStatus = "draft" | "review" | "published" | "approved" | "archived";

type WikiRecord = {
  id: string;
  title: string;
  kind: WikiKind;
  domain: string;
  sourceTable: string;
  ownerRole: string;
  status: WikiStatus;
  summary: string;
  body: string;
  nextReview: string;
  relatedRoute: string;
  updatedAt: string;
};

type WikiDraft = Omit<WikiRecord, "updatedAt">;

const WIKI_ROUTE = "/wiki";
const WIKI_STORAGE_KEY = "atlas-maison-wiki-control-records";
const WIKI_SOURCE_TABLES = ["activity_logs", "client_settings", "field_mappings"];
const wikiKinds: WikiKind[] = ["SOP", "Definition", "Workflow Rule", "Table Map", "System Note"];
const wikiStatuses: WikiStatus[] = ["draft", "review", "published", "approved", "archived"];
const domains = ["Finance", "Catering CRM", "Operations", "Inventory", "Marketing", "HR", "Documents", "Settings"];
const roles = ["Owner", "Manager", "Staff", "Accountant / Viewer", "All roles"];
const routes = ["/", "/sales", "/catering", "/operations", "/inventory", "/finance", "/finance/expenses", "/finance/month-close", "/marketing", "/hr", "/documents", "/settings"];

const seedWikiRecords: WikiRecord[] = [
  {
    id: "wiki-daily-close",
    title: "Daily close SOP",
    kind: "SOP",
    domain: "Finance",
    sourceTable: "feedme_daily_sales",
    ownerRole: "Manager",
    status: "published",
    summary: "Staff enters FeedMe close, manager reviews, owner approves exceptions.",
    body: "Daily sales must reconcile cash, card, TNG, DuitNow and other payment totals before owner review.",
    nextReview: "2026-07-01",
    relatedRoute: "/sales",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "wiki-catering-ar",
    title: "Catering AR definition",
    kind: "Definition",
    domain: "Catering CRM",
    sourceTable: "payment_milestones",
    ownerRole: "Owner",
    status: "approved",
    summary: "Unpaid deposit and unpaid balance milestones are receivables until collected.",
    body: "Catering AR is not recognized as collected cash until the deposit or balance paid date is captured.",
    nextReview: "2026-07-15",
    relatedRoute: "/catering",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "wiki-receipt-rule",
    title: "Receipt before expense approval",
    kind: "Workflow Rule",
    domain: "Finance",
    sourceTable: "expenses",
    ownerRole: "Owner",
    status: "review",
    summary: "Expenses can be drafted without receipt, but approval requires receipt coverage.",
    body: "Supplier bills, reimbursements and delivery costs should carry receipt proof before moving into approved P&L.",
    nextReview: "2026-06-30",
    relatedRoute: "/finance/expenses",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "wiki-table-map",
    title: "Core ERP table map",
    kind: "Table Map",
    domain: "Settings",
    sourceTable: "field_mappings",
    ownerRole: "Manager",
    status: "published",
    summary: "Supabase atlas schema tables map each page workflow back to Command Center.",
    body: systemTables.slice(0, 12).join(", "),
    nextReview: "2026-08-01",
    relatedRoute: "/settings",
    updatedAt: "2026-06-14T00:00:00.000Z"
  }
];

const emptyDraft: WikiDraft = {
  id: "",
  title: "",
  kind: "SOP",
  domain: "Finance",
  sourceTable: "activity_logs",
  ownerRole: "Manager",
  status: "draft",
  summary: "",
  body: "",
  nextReview: "2026-07-01",
  relatedRoute: "/wiki"
};

function makeWikiId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `wiki-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `wiki-${Date.now().toString(36)}`;
}

function loadLocalWikiRecords() {
  if (typeof window === "undefined") return seedWikiRecords;

  const raw = window.localStorage.getItem(WIKI_STORAGE_KEY);
  if (!raw) return seedWikiRecords;

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as WikiRecord[] : seedWikiRecords;
  } catch {
    return seedWikiRecords;
  }
}

function saveLocalWikiRecords(rows: WikiRecord[]) {
  window.localStorage.setItem(WIKI_STORAGE_KEY, JSON.stringify(rows));
}

function draftToWiki(draft: WikiDraft): WikiRecord {
  const title = draft.title.trim() || "Untitled wiki record";

  return {
    ...draft,
    id: draft.id || makeWikiId(),
    title,
    sourceTable: draft.sourceTable.trim() || "activity_logs",
    summary: draft.summary.trim() || "No summary entered",
    body: draft.body.trim() || "No detailed rule entered",
    updatedAt: new Date().toISOString()
  };
}

function statusClass(status: WikiStatus) {
  if (status === "approved" || status === "published") return "bg-emerald-50 text-emerald-700";
  if (status === "review") return "bg-amber-50 text-amber-800";
  if (status === "archived") return "bg-slate-100 text-slate-700";
  return "bg-muted text-muted-foreground";
}

function wikiErpRecords(rows: WikiRecord[]): EditableErpRecord[] {
  return [...rows]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((row) => ({
      id: row.id,
      title: row.title,
      subtitle: `${row.kind} - ${row.domain} - atlas.${row.sourceTable}`,
      status: row.status,
      owner: row.ownerRole,
      nextAction: row.status === "review" ? "Approve or revise" : `Review by ${row.nextReview}`,
      editableBy: "Owner / Manager",
      lockState: row.status === "approved" || row.status === "published" ? "Versioned; publish updates intentionally" : "Draft editable",
      amount: row.kind,
      updatedAt: row.updatedAt,
      source: "admin"
    }));
}

function publishWikiRecords(rows: WikiRecord[]) {
  const records = wikiErpRecords(rows);
  const existing = loadLocalErpRecords(WIKI_ROUTE, []);
  const ids = new Set(records.map((record) => record.id));
  saveLocalErpRecords(WIKI_ROUTE, [
    ...records,
    ...existing.filter((record) => !ids.has(record.id))
  ]);
  return records[0];
}

function removePublishedWikiRecord(recordId: string) {
  const existing = loadLocalErpRecords(WIKI_ROUTE, []);
  saveLocalErpRecords(WIKI_ROUTE, existing.filter((record) => record.id !== recordId));
}

function NativeSelect({
  label,
  value,
  onChange,
  children
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <select
      aria-label={label}
      className="h-9 w-full rounded-4xl border border-input bg-input/30 px-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      onChange={(event) => onChange(event.target.value)}
      value={value}
    >
      {children}
    </select>
  );
}

export function WikiControlConsole() {
  const [rows, setRows] = useState<WikiRecord[]>(seedWikiRecords);
  const [draft, setDraft] = useState<WikiDraft>(emptyDraft);
  const [formOpen, setFormOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase wiki sync ready" : "Local wiki control active");

  useEffect(() => {
    const localRows = loadLocalWikiRecords();
    setRows(localRows);
    publishWikiRecords(localRows);
  }, []);

  const totals = useMemo(() => ({
    records: rows.length,
    published: rows.filter((row) => row.status === "published" || row.status === "approved").length,
    review: rows.filter((row) => row.status === "review" || row.status === "draft").length,
    tableMaps: rows.filter((row) => row.kind === "Table Map").length
  }), [rows]);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;

    return rows.filter((row) =>
      [row.title, row.kind, row.domain, row.sourceTable, row.ownerRole, row.status, row.summary, row.relatedRoute]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [query, rows]);

  function persist(nextRows: WikiRecord[], status: string) {
    setRows(nextRows);
    saveLocalWikiRecords(nextRows);
    publishWikiRecords(nextRows);
    setSyncStatus(status);
  }

  async function syncWikiRecord(record: WikiRecord, nextRows: WikiRecord[]) {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setSyncStatus("Wiki record saved locally. Add Supabase env to sync.");
      return;
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setSyncStatus("Wiki record saved locally. Sign in for Supabase sync.");
      return;
    }

    await supabase.from("field_mappings").upsert({
      client_key: activeClient.key,
      source_system: "Wiki",
      import_type: record.kind,
      source_field: record.title,
      target_field: record.sourceTable,
      transform_rule: `${record.domain}: ${record.summary}`,
      required: record.status === "approved" || record.status === "published"
    }, { onConflict: "client_key,source_system,import_type,source_field" });

    await supabase.from("activity_logs").insert({
      actor_id: session.user.id,
      action: "wiki.record_saved",
      owner_table: "field_mappings",
      owner_id: null,
      metadata: {
        record,
        route: WIKI_ROUTE,
        sourceTables: WIKI_SOURCE_TABLES
      }
    });

    const publishedCount = nextRows.filter((row) => row.status === "published" || row.status === "approved").length;
    await supabase
      .from("client_settings")
      .update({
        approval_rules: {
          wikiPublishedCount: publishedCount,
          wikiLastPublishedTitle: record.title,
          wikiLastPublishedAt: new Date().toISOString()
        }
      })
      .eq("client_key", activeClient.key);

    const commandRecord = wikiErpRecords([record])[0];
    const erpResult = await upsertSupabaseErpRecord(supabase, WIKI_ROUTE, commandRecord, WIKI_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, WIKI_ROUTE, "wiki_record_saved", commandRecord, WIKI_SOURCE_TABLES);
    }

    setSyncStatus("Wiki record saved to Supabase");
  }

  function saveWikiRecord() {
    const record = draftToWiki(draft);
    const nextRows = rows.some((row) => row.id === record.id)
      ? rows.map((row) => (row.id === record.id ? record : row))
      : [record, ...rows];

    persist(nextRows, "Wiki record saved locally.");
    void syncWikiRecord(record, nextRows);
    setDraft(emptyDraft);
    setFormOpen(false);
  }

  function editWikiRecord(record: WikiRecord) {
    setDraft({
      id: record.id,
      title: record.title,
      kind: record.kind,
      domain: record.domain,
      sourceTable: record.sourceTable,
      ownerRole: record.ownerRole,
      status: record.status,
      summary: record.summary,
      body: record.body,
      nextReview: record.nextReview,
      relatedRoute: record.relatedRoute
    });
    setFormOpen(true);
  }

  function openCreateWikiRecord() {
    setDraft(emptyDraft);
    setFormOpen(true);
  }

  function closeWikiForm() {
    setFormOpen(false);
    setDraft(emptyDraft);
  }

  function updateWikiRecord(record: WikiRecord, patch: Partial<WikiRecord>, status: string) {
    const nextRecord = { ...record, ...patch, updatedAt: new Date().toISOString() };
    const nextRows = rows.map((row) => (row.id === record.id ? nextRecord : row));

    persist(nextRows, status);
    void syncWikiRecord(nextRecord, nextRows);
  }

  async function syncDeleteWikiRecord(record: WikiRecord, nextRows: WikiRecord[]) {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setSyncStatus("Wiki record deleted locally. Add Supabase env to sync delete.");
      return;
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setSyncStatus("Wiki record deleted locally. Sign in for Supabase delete.");
      return;
    }

    const { error: mappingError } = await supabase
      .from("field_mappings")
      .delete()
      .eq("client_key", activeClient.key)
      .eq("source_system", "Wiki")
      .eq("import_type", record.kind)
      .eq("source_field", record.title);

    if (mappingError) {
      setSyncStatus(`Wiki record deleted locally. Supabase field mapping delete pending: ${mappingError.message}`);
      return;
    }

    const publishedCount = nextRows.filter((row) => row.status === "published" || row.status === "approved").length;
    await supabase
      .from("client_settings")
      .update({
        approval_rules: {
          wikiPublishedCount: publishedCount,
          wikiLastDeletedTitle: record.title,
          wikiLastDeletedAt: new Date().toISOString()
        }
      })
      .eq("client_key", activeClient.key);

    const commandRecord = wikiErpRecords([record])[0];
    const erpResult = await deleteSupabaseErpRecord(supabase, record.id);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, WIKI_ROUTE, "wiki_record_deleted", commandRecord, WIKI_SOURCE_TABLES);
    }

    setSyncStatus(erpResult.ok ? "Wiki record deleted from Supabase" : erpResult.status);
  }

  async function deleteWikiRecord(record: WikiRecord) {
    if (!(await confirmDestructiveAction({ itemName: `wiki record ${record.title}` }))) return;

    const nextRows = rows.filter((row) => row.id !== record.id);
    persist(nextRows, "Wiki record deleted locally.");
    removePublishedWikiRecord(record.id);
    void syncDeleteWikiRecord(record, nextRows);
  }

  function updateDraft(field: keyof WikiDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="wiki-control-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>Business Wiki Control</CardTitle>
            <CardDescription>
              Create SOPs, definitions, workflow rules and table maps that staff can use and Command Center can track.
            </CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 md:grid-cols-4">
          <MetricCard detail="SOPs, definitions and rules" label="Wiki Records" value={`${totals.records}`} />
          <MetricCard detail="Published or approved" label="Live Knowledge" tone="good" value={`${totals.published}`} />
          <MetricCard detail="Draft or review records" label="Needs Review" tone="warn" value={`${totals.review}`} />
          <MetricCard detail="Table definitions" label="Table Maps" value={`${totals.tableMaps}`} />
        </section>

        <FormDialog
          badge={draft.id ? "Edit wiki record" : "Create wiki record"}
          closeLabel="Close wiki form"
          description="Create SOPs, definitions, workflow rules and table maps for the team."
          onClose={closeWikiForm}
          open={formOpen}
          title={draft.id ? "Edit Wiki Record" : "Create Wiki Record"}
        >
          <section className="grid gap-3 rounded-2xl border bg-background p-4 md:grid-cols-2 xl:grid-cols-6">
            <Input aria-label="Wiki title" className="xl:col-span-2" onChange={(event) => updateDraft("title", event.target.value)} placeholder="Wiki title" value={draft.title} />
            <NativeSelect label="Wiki type" onChange={(value) => updateDraft("kind", value)} value={draft.kind}>
              {wikiKinds.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
            </NativeSelect>
            <NativeSelect label="Business domain" onChange={(value) => updateDraft("domain", value)} value={draft.domain}>
              {domains.map((domain) => <option key={domain} value={domain}>{domain}</option>)}
            </NativeSelect>
            <Input aria-label="Source table" onChange={(event) => updateDraft("sourceTable", event.target.value)} placeholder="atlas table" value={draft.sourceTable} />
            <NativeSelect label="Wiki status" onChange={(value) => updateDraft("status", value)} value={draft.status}>
              {wikiStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
            </NativeSelect>
            <NativeSelect label="Owner role" onChange={(value) => updateDraft("ownerRole", value)} value={draft.ownerRole}>
              {roles.map((role) => <option key={role} value={role}>{role}</option>)}
            </NativeSelect>
            <NativeSelect label="Related route" onChange={(value) => updateDraft("relatedRoute", value)} value={draft.relatedRoute}>
              {routes.map((route) => <option key={route} value={route}>{route}</option>)}
            </NativeSelect>
            <Input aria-label="Next review date" onChange={(event) => updateDraft("nextReview", event.target.value)} placeholder="Next review date" value={draft.nextReview} />
            <Input aria-label="Wiki summary" className="xl:col-span-3" onChange={(event) => updateDraft("summary", event.target.value)} placeholder="Short summary" value={draft.summary} />
            <Textarea
              aria-label="Wiki body"
              className="min-h-24 xl:col-span-6"
              onChange={(event) => updateDraft("body", event.target.value)}
              placeholder="SOP steps, definition, rule, table notes, approval context"
              value={draft.body}
            />
            <div className="flex flex-wrap gap-2 xl:col-span-6">
              <Button className="gap-2" onClick={saveWikiRecord} type="button">
                {draft.id ? <RiSave3Line className="size-4" /> : <RiBookOpenLine className="size-4" />}
                {draft.id ? "Save wiki record" : "Create wiki record"}
              </Button>
              <Button onClick={closeWikiForm} type="button" variant="outline">Cancel</Button>
            </div>
          </section>
        </FormDialog>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold">Wiki records list</h3>
            <p className="text-sm text-muted-foreground">Every row can be edited, published, approved, archived or deleted from the GUI.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button className="gap-2" onClick={openCreateWikiRecord} type="button">
              <RiBookOpenLine className="size-4" />
              Create wiki record
            </Button>
            <Input
              aria-label="Search wiki"
              className="h-9 sm:w-72"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search wiki"
              value={query}
            />
          </div>
        </div>

        <div className="grid gap-3 md:hidden">
          {filteredRows.map((record) => (
            <div className="rounded-2xl border bg-background p-4" key={`mobile-${record.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{record.title}</div>
                  <p className="text-xs text-muted-foreground">{record.kind} - {record.domain}</p>
                </div>
                <Badge className={statusClass(record.status)} variant="secondary">{record.status}</Badge>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">{record.summary}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => editWikiRecord(record)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                <Button onClick={() => updateWikiRecord(record, { status: "published" }, "Wiki record published locally.")} size="sm" type="button" variant="outline"><RiBookOpenLine className="size-4" /> Publish</Button>
                <Button onClick={() => updateWikiRecord(record, { status: "approved" }, "Wiki record approved locally.")} size="sm" type="button" variant="outline"><RiCheckboxCircleLine className="size-4" /> Approve</Button>
                <Button onClick={() => updateWikiRecord(record, { status: "archived" }, "Wiki record archived locally.")} size="sm" type="button" variant="outline"><RiArchiveLine className="size-4" /> Archive</Button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden rounded-2xl border bg-background md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Wiki Record</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Domain</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Review</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((record) => (
                <TableRow key={record.id}>
                  <TableCell className="whitespace-normal">
                    <div className="font-medium">{record.title}</div>
                    <p className="text-xs text-muted-foreground">{record.summary}</p>
                  </TableCell>
                  <TableCell>{record.kind}</TableCell>
                  <TableCell>{record.domain}</TableCell>
                  <TableCell className="font-mono text-xs">atlas.{record.sourceTable}</TableCell>
                  <TableCell><Badge className={statusClass(record.status)} variant="secondary">{record.status}</Badge></TableCell>
                  <TableCell className="whitespace-normal">
                    <div>{record.nextReview}</div>
                    <p className="text-xs text-muted-foreground">{record.ownerRole}</p>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button onClick={() => editWikiRecord(record)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                      <Button onClick={() => updateWikiRecord(record, { status: "published" }, "Wiki record published locally.")} size="sm" type="button" variant="outline">Publish</Button>
                      <Button onClick={() => updateWikiRecord(record, { status: "approved" }, "Wiki record approved locally.")} size="sm" type="button" variant="outline">Approve</Button>
                      <Button onClick={() => updateWikiRecord(record, { status: "archived" }, "Wiki record archived locally.")} size="sm" type="button" variant="outline">Archive</Button>
                      <Button className="text-destructive" onClick={() => void deleteWikiRecord(record)} size="sm" type="button" variant="outline"><RiDeleteBinLine className="size-4" /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
