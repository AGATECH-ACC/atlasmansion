"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine,
  RiAlarmWarningLine,
  RiArrowRightSLine,
  RiCheckboxCircleLine,
  RiDeleteBinLine,
  RiEditLine,
  RiEyeLine,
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
import {
  deleteSupabaseErpRecord,
  type EditableErpRecord,
  getSupabaseSession,
  loadLocalErpRecords,
  loadSupabaseRouteRecords,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";

type CommandStatus = "open" | "acknowledged" | "resolved" | "escalated" | "blocked";
type CommandSeverity = "low" | "medium" | "high" | "critical";
type CommandCategory = "approval" | "finance" | "sales" | "operations" | "inventory" | "hr" | "system";

type CommandCenterRecord = {
  id: string;
  title: string;
  category: CommandCategory;
  route: string;
  severity: CommandSeverity;
  status: CommandStatus;
  owner: string;
  amount: string;
  nextAction: string;
  detail: string;
  dueDate: string;
  updatedAt: string;
};

type CommandDraft = Omit<CommandCenterRecord, "updatedAt">;

const COMMAND_ROUTE = "/";
const COMMAND_STORAGE_KEY = "atlas-maison-command-center-records";
const COMMAND_SOURCE_TABLES = [
  "feedme_daily_sales",
  "expenses",
  "catering_jobs",
  "approvals",
  "monthly_closes",
  "activity_logs"
];

const categoryOptions: CommandCategory[] = ["approval", "finance", "sales", "operations", "inventory", "hr", "system"];
const severityOptions: CommandSeverity[] = ["low", "medium", "high", "critical"];
const statusOptions: CommandStatus[] = ["open", "acknowledged", "resolved", "escalated", "blocked"];
const routeOptions = ["/", "/sales", "/catering", "/operations", "/inventory", "/finance", "/finance/expenses", "/finance/month-close", "/documents", "/marketing", "/hr", "/wiki", "/settings"];

const seedCommands: CommandCenterRecord[] = [
  {
    id: "command-expense-approval",
    title: "Expenses awaiting owner approval",
    category: "approval",
    route: "/finance/expenses",
    severity: "high",
    status: "open",
    owner: "Owner",
    amount: "RM 3,100",
    nextAction: "Approve or move supplier bills back to draft",
    detail: "Supplier bill and payroll items are waiting before they affect P&L.",
    dueDate: "2026-06-15",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "command-catering-ar",
    title: "Catering AR due this week",
    category: "sales",
    route: "/catering",
    severity: "medium",
    status: "acknowledged",
    owner: "Manager",
    amount: "RM 7,640",
    nextAction: "Collect deposit and balance follow-ups",
    detail: "Three active catering jobs still have receivable exposure.",
    dueDate: "2026-06-17",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "command-transfer-variance",
    title: "Kiosk transfer variance",
    category: "operations",
    route: "/operations",
    severity: "medium",
    status: "open",
    owner: "Manager",
    amount: "86 pcs",
    nextAction: "Match production transfer against Eco Botanic receipt",
    detail: "Eco Botanic receiving count differs from main production transfer.",
    dueDate: "2026-06-15",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "command-low-stock",
    title: "Low stock exposure",
    category: "inventory",
    route: "/inventory",
    severity: "high",
    status: "open",
    owner: "Manager",
    amount: "5 items",
    nextAction: "Raise reorder or explain variance",
    detail: "Butter, chocolate batons and gift sleeves are below reorder threshold.",
    dueDate: "2026-06-16",
    updatedAt: "2026-06-14T00:00:00.000Z"
  }
];

const emptyDraft: CommandDraft = {
  id: "",
  title: "",
  category: "approval",
  route: "/finance",
  severity: "medium",
  status: "open",
  owner: "Owner",
  amount: "",
  nextAction: "Review command",
  detail: "",
  dueDate: "2026-06-15"
};

function makeCommandId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `command-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `command-${Date.now().toString(36)}`;
}

function loadLocalCommandRows() {
  if (typeof window === "undefined") return seedCommands;

  const raw = window.localStorage.getItem(COMMAND_STORAGE_KEY);
  if (!raw) return seedCommands;

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as CommandCenterRecord[] : seedCommands;
  } catch {
    return seedCommands;
  }
}

function saveLocalCommandRows(rows: CommandCenterRecord[]) {
  window.localStorage.setItem(COMMAND_STORAGE_KEY, JSON.stringify(rows));
}

function statusClass(status: CommandStatus) {
  if (status === "resolved") return "bg-emerald-50 text-emerald-700";
  if (status === "escalated" || status === "blocked") return "bg-red-50 text-red-700";
  if (status === "acknowledged") return "bg-blue-50 text-blue-700";
  return "bg-amber-50 text-amber-800";
}

function severityClass(severity: CommandSeverity) {
  if (severity === "critical") return "bg-red-50 text-red-700";
  if (severity === "high") return "bg-amber-50 text-amber-800";
  if (severity === "medium") return "bg-blue-50 text-blue-700";
  return "bg-muted text-muted-foreground";
}

function draftToCommand(draft: CommandDraft): CommandCenterRecord {
  return {
    ...draft,
    id: draft.id || makeCommandId(),
    title: draft.title.trim() || "Untitled command",
    amount: draft.amount.trim(),
    owner: draft.owner.trim() || "Manager",
    nextAction: draft.nextAction.trim() || "Review command",
    detail: draft.detail.trim() || "No detail entered.",
    updatedAt: new Date().toISOString()
  };
}

function commandToDraft(record: CommandCenterRecord): CommandDraft {
  const { updatedAt: _updatedAt, ...draft } = record;
  return draft;
}

function commandErpRecords(rows: CommandCenterRecord[]): EditableErpRecord[] {
  return [...rows]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((row) => ({
      id: row.id,
      title: row.title,
      subtitle: `${row.category} - ${row.route} - ${row.detail}`,
      status: row.status,
      owner: row.owner,
      nextAction: row.status === "resolved" ? "Closed" : row.nextAction,
      editableBy: row.status === "resolved" ? "Owner correction" : "Owner / Manager",
      lockState: row.status === "resolved" ? "Resolved; reopen to edit" : "Live command",
      amount: row.amount,
      updatedAt: row.updatedAt,
      source: "admin"
    }));
}

function publishCommandRows(rows: CommandCenterRecord[]) {
  const records = commandErpRecords(rows);
  saveLocalErpRecords(COMMAND_ROUTE, records);
  return records[0];
}

function erpRecordToCommand(record: EditableErpRecord): CommandCenterRecord {
  const status = statusOptions.includes(record.status as CommandStatus) ? record.status as CommandStatus : "open";

  return {
    id: record.id,
    title: record.title,
    category: "system",
    route: "/",
    severity: status === "resolved" ? "low" : "medium",
    status,
    owner: record.owner,
    amount: record.amount || "",
    nextAction: record.nextAction,
    detail: record.subtitle,
    dueDate: "2026-06-15",
    updatedAt: record.updatedAt ?? new Date().toISOString()
  };
}

function NativeSelect<T extends string>({
  label,
  value,
  onChange,
  options
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: T[];
}) {
  return (
    <label className="grid gap-2 text-sm font-medium">
      {label}
      <select
        className="h-10 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onChange={(event) => onChange(event.target.value as T)}
        value={value}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CommandCenterControlConsole() {
  const [rows, setRows] = useState<CommandCenterRecord[]>(seedCommands);
  const [draft, setDraft] = useState<CommandDraft>(emptyDraft);
  const [formOpen, setFormOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [syncStatus, setSyncStatus] = useState("Local command queue ready");

  useEffect(() => {
    const localRows = loadLocalCommandRows();
    setRows(localRows);
    publishCommandRows(localRows);

    if (!hasBrowserSupabaseEnv()) return;

    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    getSupabaseSession(supabase).then((session) => {
      if (!session) {
        setSyncStatus("Local sync. Sign in for Supabase.");
        return;
      }

      loadSupabaseRouteRecords(supabase, COMMAND_ROUTE).then(({ records, error }) => {
        if (error || !records?.length) {
          setSyncStatus("Local queue ready. Supabase syncs on save.");
          return;
        }

        const remoteRows = records.map(erpRecordToCommand);
        saveLocalCommandRows(remoteRows);
        setRows(remoteRows);
        setSyncStatus("Loaded from Supabase.");
      });
    });
  }, []);

  const totals = useMemo(() => {
    const liveRows = rows.filter((row) => row.status !== "resolved");

    return {
      open: liveRows.length,
      critical: liveRows.filter((row) => row.severity === "critical" || row.severity === "high").length,
      dueToday: liveRows.filter((row) => row.dueDate <= "2026-06-15").length,
      resolved: rows.filter((row) => row.status === "resolved").length
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;

    return rows.filter((row) => [
      row.title,
      row.category,
      row.route,
      row.severity,
      row.status,
      row.owner,
      row.amount,
      row.nextAction,
      row.detail
    ].some((value) => value.toLowerCase().includes(needle)));
  }, [query, rows]);

  function persist(nextRows: CommandCenterRecord[]) {
    setRows(nextRows);
    saveLocalCommandRows(nextRows);
    publishCommandRows(nextRows);
    setSyncStatus("Saved locally and published to datatable.");
  }

  async function syncCommand(action: string, record: CommandCenterRecord) {
    if (!hasBrowserSupabaseEnv()) return;

    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    const session = await getSupabaseSession(supabase);
    if (!session) return;

    const erpRecord = commandErpRecords([record])[0];
    const result = await upsertSupabaseErpRecord(supabase, COMMAND_ROUTE, erpRecord, COMMAND_SOURCE_TABLES);
    await logSupabaseErpRecordAction(supabase, COMMAND_ROUTE, action, erpRecord, COMMAND_SOURCE_TABLES);
    setSyncStatus(result.status);
  }

  function saveCommand() {
    const record = draftToCommand(draft);
    const nextRows = rows.some((row) => row.id === record.id)
      ? rows.map((row) => row.id === record.id ? record : row)
      : [record, ...rows];

    persist(nextRows);
    setDraft(emptyDraft);
    setFormOpen(false);
    void syncCommand(draft.id ? "update" : "create", record);
  }

  function openCreateCommand() {
    setDraft(emptyDraft);
    setFormOpen(true);
  }

  function editCommand(row: CommandCenterRecord) {
    setDraft(commandToDraft(row));
    setFormOpen(true);
  }

  function closeCommandForm() {
    setFormOpen(false);
    setDraft(emptyDraft);
  }

  function updateCommand(id: string, changes: Partial<CommandCenterRecord>) {
    const current = rows.find((row) => row.id === id);
    if (!current) return;

    const updated = {
      ...current,
      ...changes,
      updatedAt: new Date().toISOString()
    };
    const nextRows = rows.map((row) => row.id === id ? updated : row);

    persist(nextRows);
    void syncCommand("update", updated);
  }

  async function deleteCommand(id: string) {
    const command = rows.find((row) => row.id === id);
    if (!(await confirmDestructiveAction({ itemName: command?.title ? `command ${command.title}` : "this command" }))) return;

    const nextRows = rows.filter((row) => row.id !== id);
    persist(nextRows);

    if (!hasBrowserSupabaseEnv()) return;

    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    const session = await getSupabaseSession(supabase);
    if (!session) return;

    const result = await deleteSupabaseErpRecord(supabase, id);
    setSyncStatus(result.status);
  }

  function updateDraft<T extends keyof CommandDraft>(key: T, value: CommandDraft[T]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="command-center-control-console">
      <CardHeader>
        <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <CardTitle>Command Center Control</CardTitle>
            <CardDescription className="break-words">
              Create, assign, route, acknowledge, escalate and resolve commands from the first screen.
            </CardDescription>
          </div>
          <span className="max-w-full rounded-4xl bg-secondary px-3 py-1 text-left text-xs font-medium leading-relaxed text-secondary-foreground">
            {syncStatus}
          </span>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard detail="Open, acknowledged, escalated or blocked" label="Active Commands" value={String(totals.open)} />
          <MetricCard detail="High and critical severity" label="Priority Risk" tone="danger" value={String(totals.critical)} />
          <MetricCard detail="Due on or before today" label="Due Today" tone="warn" value={String(totals.dueToday)} />
          <MetricCard detail="Closed commands" label="Resolved" tone="good" value={String(totals.resolved)} />
        </section>

        <FormDialog
          badge={draft.id ? "Edit command" : "Create command"}
          closeLabel="Close command form"
          description="Send work to a module page and publish it into the Command Center datatable."
          onClose={closeCommandForm}
          open={formOpen}
          title={draft.id ? "Edit Command" : "Create Command"}
        >
        <section className="grid gap-4 rounded-2xl border bg-muted/20 p-4">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="grid gap-2 text-sm font-medium xl:col-span-2">
              Command title
              <Input onChange={(event) => updateDraft("title", event.target.value)} placeholder="e.g. Supplier approval needed" value={draft.title} />
            </label>
            <NativeSelect label="Command category" onChange={(value) => updateDraft("category", value)} options={categoryOptions} value={draft.category} />
            <NativeSelect label="Command route" onChange={(value) => updateDraft("route", value)} options={routeOptions} value={draft.route} />
            <NativeSelect label="Command severity" onChange={(value) => updateDraft("severity", value)} options={severityOptions} value={draft.severity} />
            <NativeSelect label="Command status" onChange={(value) => updateDraft("status", value)} options={statusOptions} value={draft.status} />
            <label className="grid gap-2 text-sm font-medium">
              Command owner
              <Input onChange={(event) => updateDraft("owner", event.target.value)} value={draft.owner} />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Command amount
              <Input onChange={(event) => updateDraft("amount", event.target.value)} placeholder="RM 0" value={draft.amount} />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Command due date
              <Input onChange={(event) => updateDraft("dueDate", event.target.value)} type="date" value={draft.dueDate} />
            </label>
            <label className="grid gap-2 text-sm font-medium xl:col-span-2">
              Command next action
              <Input onChange={(event) => updateDraft("nextAction", event.target.value)} value={draft.nextAction} />
            </label>
            <label className="grid gap-2 text-sm font-medium xl:col-span-2">
              Command detail
              <Textarea onChange={(event) => updateDraft("detail", event.target.value)} rows={3} value={draft.detail} />
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={saveCommand} type="button">
              <RiSave3Line className="size-4" />
              {draft.id ? "Save command" : "Create command"}
            </Button>
            <Button onClick={closeCommandForm} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </section>
        </FormDialog>

        <section className="grid gap-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h3 className="font-heading text-base">Command Queue List</h3>
              <p className="text-sm text-muted-foreground">Each row is editable here and visible in the shared route datatable below.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button className="gap-2" onClick={openCreateCommand} type="button">
                <RiAddLine className="size-4" />
                Create command
              </Button>
              <Input
                aria-label="Search command center"
                className="h-9 sm:w-72 lg:max-w-xs"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search command center"
                value={query}
              />
            </div>
          </div>

          <div className="grid gap-3 md:hidden">
            {filteredRows.map((row) => (
              <div className="grid gap-3 rounded-2xl bg-muted/50 p-4" key={row.id}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold">{row.title}</div>
                    <p className="text-sm text-muted-foreground">{row.detail}</p>
                  </div>
                  <RiAlarmWarningLine className="size-5 shrink-0 text-primary" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge className={statusClass(row.status)} variant="secondary">{row.status}</Badge>
                  <Badge className={severityClass(row.severity)} variant="secondary">{row.severity}</Badge>
                  <Badge variant="secondary">{row.route}</Badge>
                </div>
                <div className="grid gap-1 text-sm">
                  <span>{row.owner} - {row.amount || "No amount"}</span>
                  <span className="text-muted-foreground">{row.nextAction}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => editCommand(row)} size="sm" type="button" variant="outline">
                    <RiEditLine className="size-4" />
                    Edit
                  </Button>
                  <Button onClick={() => updateCommand(row.id, { status: "acknowledged" })} size="sm" type="button" variant="outline">
                    <RiEyeLine className="size-4" />
                    Ack
                  </Button>
                  <Button onClick={() => updateCommand(row.id, { status: "resolved" })} size="sm" type="button" variant="outline">
                    <RiCheckboxCircleLine className="size-4" />
                    Resolve
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href={row.route}>
                      Open
                      <RiArrowRightSLine className="size-4" />
                    </Link>
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Command</TableHead>
                  <TableHead>Route</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead>Risk</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="font-medium">{row.title}</div>
                      <div className="text-sm text-muted-foreground">{row.nextAction}</div>
                    </TableCell>
                    <TableCell>
                      <Button asChild size="sm" variant="outline">
                        <Link href={row.route}>{row.route}</Link>
                      </Button>
                    </TableCell>
                    <TableCell>
                      <div>{row.owner}</div>
                      <div className="text-sm text-muted-foreground">{row.amount || "No amount"}</div>
                    </TableCell>
                    <TableCell>
                      <Badge className={severityClass(row.severity)} variant="secondary">{row.severity}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge className={statusClass(row.status)} variant="secondary">{row.status}</Badge>
                    </TableCell>
                    <TableCell>{row.dueDate}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button onClick={() => editCommand(row)} size="sm" type="button" variant="outline">
                          <RiEditLine className="size-4" />
                          Edit
                        </Button>
                        <Button onClick={() => updateCommand(row.id, { status: "acknowledged" })} size="sm" type="button" variant="outline">
                          <RiEyeLine className="size-4" />
                          Ack
                        </Button>
                        <Button onClick={() => updateCommand(row.id, { status: "escalated", severity: "critical" })} size="sm" type="button" variant="outline">
                          <RiAlarmWarningLine className="size-4" />
                          Escalate
                        </Button>
                        <Button onClick={() => updateCommand(row.id, { status: "resolved" })} size="sm" type="button" variant="outline">
                          <RiCheckboxCircleLine className="size-4" />
                          Resolve
                        </Button>
                        <Button onClick={() => void deleteCommand(row.id)} size="sm" type="button" variant="destructive">
                          <RiDeleteBinLine className="size-4" />
                          Delete
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
