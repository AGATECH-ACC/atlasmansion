"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine,
  RiDeleteBinLine,
  RiEditLine,
  RiRefreshLine,
  RiSave3Line,
  RiShieldUserLine,
  RiUserFollowLine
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
  getSupabaseSession,
  loadLocalErpRecords,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  type EditableErpRecord,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";
import type { AppRole } from "@/lib/db/types";

type StaffStatus = "active" | "onboarding" | "inactive" | "external";

type StaffRecord = {
  id: string;
  remoteId?: string;
  fullName: string;
  role: AppRole;
  phone: string;
  outlets: string[];
  shiftName: string;
  shiftDate: string;
  shiftStatus: string;
  status: StaffStatus;
  notes: string;
  updatedAt: string;
};

type StaffDraft = {
  id: string;
  remoteId?: string;
  fullName: string;
  role: AppRole;
  phone: string;
  outlets: string;
  shiftName: string;
  shiftDate: string;
  shiftStatus: string;
  status: StaffStatus;
  notes: string;
};

const HR_ROUTE = "/hr";
const HR_STORAGE_KEY = "atlas-maison-hr-control-records";
const HR_SOURCE_TABLES = ["staff_members", "outlets", "outlet_shifts", "approvals", "activity_logs"];
const roleOptions: AppRole[] = ["owner", "manager", "staff", "accountant", "viewer"];
const statusOptions: StaffStatus[] = ["active", "onboarding", "inactive", "external"];
const outletOptions = ["Main Outlet", "Eco Botanic Kiosk", "Catering", "Production"];

const seedStaff: StaffRecord[] = [
  {
    id: "staff-owner",
    fullName: "Chi Shiong",
    role: "owner",
    phone: "",
    outlets: ["Main Outlet", "Eco Botanic Kiosk"],
    shiftName: "Owner review",
    shiftDate: "2026-06-14",
    shiftStatus: "covered",
    status: "active",
    notes: "Full access, approvals, month close, reports and exports",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "staff-raisa",
    fullName: "Raisa",
    role: "manager",
    phone: "",
    outlets: ["Main Outlet", "Catering"],
    shiftName: "Main Outlet Morning",
    shiftDate: "2026-06-14",
    shiftStatus: "covered",
    status: "active",
    notes: "Reviews daily close, catering and operations",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "staff-kiosk-backup",
    fullName: "Neoh Sea Mei",
    role: "staff",
    phone: "",
    outlets: ["Eco Botanic Kiosk"],
    shiftName: "Eco Botanic Kiosk",
    shiftDate: "2026-06-14",
    shiftStatus: "needs backup",
    status: "active",
    notes: "Kiosk access needs backup confirmation",
    updatedAt: "2026-06-14T00:00:00.000Z"
  }
];

const emptyDraft: StaffDraft = {
  id: "",
  fullName: "",
  role: "staff",
  phone: "",
  outlets: "Main Outlet",
  shiftName: "Main Outlet Morning",
  shiftDate: "2026-06-14",
  shiftStatus: "covered",
  status: "active",
  notes: ""
};

function makeStaffId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `staff-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `staff-${Date.now().toString(36)}`;
}

function splitOutlets(value: string) {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function staffToDraft(record: StaffRecord): StaffDraft {
  return {
    ...record,
    outlets: record.outlets.join(", ")
  };
}

function draftToStaff(draft: StaffDraft): StaffRecord {
  return {
    id: draft.id || makeStaffId(),
    remoteId: draft.remoteId,
    fullName: draft.fullName.trim() || "Unnamed staff",
    role: draft.role,
    phone: draft.phone.trim(),
    outlets: splitOutlets(draft.outlets).length ? splitOutlets(draft.outlets) : ["Main Outlet"],
    shiftName: draft.shiftName.trim() || "General shift",
    shiftDate: draft.shiftDate,
    shiftStatus: draft.shiftStatus.trim() || "covered",
    status: draft.status,
    notes: draft.notes.trim(),
    updatedAt: new Date().toISOString()
  };
}

function loadLocalStaff() {
  if (typeof window === "undefined") return seedStaff;

  const raw = window.localStorage.getItem(HR_STORAGE_KEY);
  if (!raw) return seedStaff;

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as StaffRecord[] : seedStaff;
  } catch {
    return seedStaff;
  }
}

function saveLocalStaff(rows: StaffRecord[]) {
  window.localStorage.setItem(HR_STORAGE_KEY, JSON.stringify(rows));
}

function staffMemberToRecord(row: {
  id: string;
  full_name: string;
  role: AppRole;
  phone: string | null;
  outlets: string[];
  shift_name: string;
  shift_date: string | null;
  shift_status: string;
  employment_status: string;
  notes: string | null;
  active: boolean;
  updated_at: string;
}): StaffRecord {
  const status = statusOptions.includes(row.employment_status as StaffStatus)
    ? row.employment_status as StaffStatus
    : row.active ? "active" : "inactive";

  return {
    id: `staff-member-${row.id}`,
    remoteId: row.id,
    fullName: row.full_name,
    role: row.role,
    phone: row.phone ?? "",
    outlets: row.outlets.length ? row.outlets : ["Main Outlet"],
    shiftName: row.shift_name,
    shiftDate: row.shift_date ?? "2026-06-14",
    shiftStatus: row.shift_status,
    status,
    notes: row.notes ?? "",
    updatedAt: row.updated_at
  };
}

function statusClass(record: StaffRecord) {
  if (record.status === "inactive") return "bg-red-50 text-red-700";
  if (record.shiftStatus.toLowerCase().includes("needs")) return "bg-amber-50 text-amber-800";
  if (record.status === "onboarding") return "bg-blue-50 text-blue-700";
  return "bg-emerald-50 text-emerald-700";
}

function hrSummaryRecord(rows: StaffRecord[]): EditableErpRecord {
  const needsReview = rows.filter((row) => row.shiftStatus.toLowerCase().includes("needs") || row.status === "onboarding").length;
  const latest = [...rows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

  return {
    id: "HR-ACCESS-ROSTER",
    title: latest?.fullName ?? "HR roster",
    subtitle: `${rows.length} staff records, ${needsReview} access or shift reviews`,
    status: needsReview ? "Review" : "Active",
    owner: needsReview ? "Manager" : "Owner",
    nextAction: needsReview ? "Review access" : "Audit next cycle",
    editableBy: "Manager",
    lockState: "Role changes audited",
    amount: `${rows.length} staff`,
    updatedAt: new Date().toISOString(),
    source: "admin"
  };
}

function publishHrSummary(rows: StaffRecord[]) {
  const record = hrSummaryRecord(rows);
  const routeRows = loadLocalErpRecords(HR_ROUTE, []);
  saveLocalErpRecords(HR_ROUTE, [record, ...routeRows.filter((row) => row.id !== record.id)]);
  return record;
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

export function HrControlConsole() {
  const [rows, setRows] = useState<StaffRecord[]>(seedStaff);
  const [draft, setDraft] = useState<StaffDraft>(emptyDraft);
  const [formOpen, setFormOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase HR sync ready" : "Local HR roster active");

  useEffect(() => {
    const localRows = loadLocalStaff();
    setRows(localRows);
    publishHrSummary(localRows);
    void loadLiveStaff();
  }, []);

  const totals = useMemo(() => ({
    activeStaff: rows.filter((row) => row.status === "active").length,
    onboarding: rows.filter((row) => row.status === "onboarding").length,
    needsReview: rows.filter((row) => row.shiftStatus.toLowerCase().includes("needs") || row.status === "onboarding").length,
    roleCount: new Set(rows.map((row) => row.role)).size
  }), [rows]);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;

    return rows.filter((row) =>
      [row.fullName, row.role, row.phone, row.outlets.join(" "), row.shiftName, row.shiftStatus, row.status, row.notes]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [query, rows]);

  function persist(nextRows: StaffRecord[], status: string) {
    setRows(nextRows);
    saveLocalStaff(nextRows);
    publishHrSummary(nextRows);
    setSyncStatus(status);
  }

  async function loadLiveStaff() {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) return;

    const session = await getSupabaseSession(supabase);

    if (!session) return;

    const { data, error } = await supabase
      .from("staff_members")
      .select("*")
      .order("updated_at", { ascending: false });

    if (error) {
      setSyncStatus(`Local HR roster active. Live staff load pending: ${error.message}`);
      return;
    }

    if (!data?.length) {
      setSyncStatus("Supabase HR sync ready. No live staff_members yet.");
      return;
    }

    const liveRows = data.map(staffMemberToRecord);
    setRows(liveRows);
    saveLocalStaff(liveRows);
    publishHrSummary(liveRows);
    setSyncStatus("Live HR roster loaded from Supabase");
  }

async function syncStaff(record: StaffRecord, nextRows: StaffRecord[]) {
    const supabase = createBrowserSupabaseClient();
    const fail = (status: string) => {
      setSyncStatus(status);
      return { ok: false, rows: nextRows, status };
    };

    if (!supabase) {
      return fail("HR record not saved. Add Supabase env to sync.");
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      return fail("HR record not saved. Sign in for Supabase sync.");
    }

    const staffPayload = {
      full_name: record.fullName,
      role: record.role,
      phone: record.phone || null,
      outlets: record.outlets,
      shift_name: record.shiftName,
      shift_date: record.shiftDate,
      shift_status: record.shiftStatus,
      employment_status: record.status,
      notes: record.notes || null,
      active: record.status !== "inactive",
      updated_at: new Date().toISOString()
    };
    const staffResult = record.remoteId
      ? await supabase
        .from("staff_members")
        .update(staffPayload)
        .eq("id", record.remoteId)
        .select()
        .single()
      : await supabase
        .from("staff_members")
        .insert(staffPayload)
        .select()
        .single();

    if (staffResult.error || !staffResult.data) {
      return fail(`HR record not saved. Supabase staff_members write failed: ${staffResult.error?.message ?? "No staff row returned."}`);
    }

    const { data: outlets, error: outletError } = await supabase
      .from("outlets")
      .select("id,name")
      .in("name", record.outlets);

    if (outletError) {
      return fail(`HR record not saved. Supabase outlets lookup failed: ${outletError.message}`);
    }

    if (outlets?.length) {
      const { error: shiftError } = await supabase.from("outlet_shifts").insert({
        outlet_id: outlets[0].id,
        shift_date: record.shiftDate,
        shift_name: record.shiftName,
        opened_by: null,
        closed_by: null,
        status: record.shiftStatus
      });

      if (shiftError) {
        return fail(`HR record not saved. Supabase outlet_shifts write failed: ${shiftError.message}`);
      }
    }

    const synced = { ...record, id: `staff-member-${staffResult.data.id}`, remoteId: staffResult.data.id };
    const syncedRows = nextRows.some((row) => row.id === record.id)
      ? nextRows.map((row) => (row.id === record.id ? synced : row))
      : [synced, ...nextRows.filter((row) => row.remoteId !== synced.remoteId)];
    const summary = publishHrSummary(syncedRows);

    const erpResult = await upsertSupabaseErpRecord(supabase, HR_ROUTE, summary, HR_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, HR_ROUTE, "hr_record_saved", summary, HR_SOURCE_TABLES);
    }

    setRows(syncedRows);
    saveLocalStaff(syncedRows);

    const status = erpResult.ok ? "HR record saved to Supabase" : `HR record saved to Supabase. Route summary pending: ${erpResult.status}`;
    setSyncStatus(status);
    return { ok: true, rows: syncedRows, status };
  }

  async function saveStaff() {
    const record = draftToStaff(draft);
    const nextRows = rows.some((row) => row.id === record.id)
      ? rows.map((row) => (row.id === record.id ? record : row))
      : [record, ...rows];

    setSyncStatus("Saving HR record to Supabase...");
    const result = await syncStaff(record, nextRows);

    if (!result.ok) {
      return;
    }

    setDraft(emptyDraft);
    setFormOpen(false);
  }

  function editStaff(record: StaffRecord) {
    setDraft(staffToDraft(record));
    setFormOpen(true);
  }

  function openCreateStaff() {
    setDraft(emptyDraft);
    setFormOpen(true);
  }

  function closeStaffForm() {
    setFormOpen(false);
    setDraft(emptyDraft);
  }

  async function markActive(record: StaffRecord) {
    const nextRecord = { ...record, status: "active" as const, shiftStatus: "covered", updatedAt: new Date().toISOString() };
    const nextRows = rows.map((row) => (row.id === record.id ? nextRecord : row));
    setSyncStatus("Saving staff status to Supabase...");
    await syncStaff(nextRecord, nextRows);
  }

  async function deactivateStaff(record: StaffRecord) {
    const nextRecord = { ...record, status: "inactive" as const, shiftStatus: "inactive", updatedAt: new Date().toISOString() };
    const nextRows = rows.map((row) => (row.id === record.id ? nextRecord : row));
    setSyncStatus("Saving staff status to Supabase...");
    await syncStaff(nextRecord, nextRows);
  }

  async function syncDeleteStaff(record: StaffRecord, nextRows: StaffRecord[]) {
    const supabase = createBrowserSupabaseClient();
    const fail = (status: string) => {
      setSyncStatus(status);
      return { ok: false, status };
    };

    if (!supabase) {
      return fail("Staff record not deleted. Add Supabase env to sync delete.");
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      return fail("Staff record not deleted. Sign in for Supabase delete.");
    }

    if (!record.remoteId) {
      return fail("Staff record not deleted. Supabase staff member was not found.");
    }

    const { error } = await supabase
      .from("staff_members")
      .delete()
      .eq("id", record.remoteId);

    if (error) {
      return fail(`Staff record not deleted. Supabase staff_members delete failed: ${error.message}`);
    }

    const summary = publishHrSummary(nextRows);
    const erpResult = nextRows.length
      ? await upsertSupabaseErpRecord(supabase, HR_ROUTE, summary, HR_SOURCE_TABLES)
      : await deleteSupabaseErpRecord(supabase, summary.id);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, HR_ROUTE, "hr_record_deleted", summary, HR_SOURCE_TABLES);
    }

    const status = erpResult.ok ? "Staff record deleted from Supabase" : `Staff record deleted from Supabase. Route summary pending: ${erpResult.status}`;
    setSyncStatus(status);
    return { ok: true, status };
  }

  async function deleteStaff(record: StaffRecord) {
    if (!(await confirmDestructiveAction({ itemName: `staff record ${record.fullName}` }))) return;

    const nextRows = rows.filter((row) => row.id !== record.id);
    setSyncStatus("Deleting staff record from Supabase...");
    const result = await syncDeleteStaff(record, nextRows);

    if (!result.ok) {
      return;
    }

    persist(nextRows, result.status);
  }

  function updateDraft(field: keyof StaffDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="hr-control-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>HR Access Control</CardTitle>
            <CardDescription>
              Create staff records, assign roles, map outlet access and keep shift coverage visible to the Command Center.
            </CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 md:grid-cols-4">
          <MetricCard detail="Active staff records" label="Active Staff" value={`${totals.activeStaff}`} />
          <MetricCard detail="Owner, manager, staff, viewer" label="Role Types" value={`${totals.roleCount}`} />
          <MetricCard detail="Draft staff records" label="Onboarding" value={`${totals.onboarding}`} />
          <MetricCard detail="Access or shift review" label="Needs Review" tone="warn" value={`${totals.needsReview}`} />
        </section>

        <FormDialog
          badge={draft.id ? "Edit staff" : "Create staff"}
          closeLabel="Close staff form"
          description="Create staff records, assign roles, map outlet access and keep shift coverage visible."
          onClose={closeStaffForm}
          open={formOpen}
          title={draft.id ? "Edit Staff" : "Create Staff"}
        >
          <section className="grid gap-3 rounded-2xl border bg-background p-4 md:grid-cols-2 xl:grid-cols-6">
            <Input aria-label="Staff name" onChange={(event) => updateDraft("fullName", event.target.value)} placeholder="Staff name" value={draft.fullName} />
            <Input aria-label="Phone" onChange={(event) => updateDraft("phone", event.target.value)} placeholder="Phone" value={draft.phone} />
            <NativeSelect label="Role" onChange={(value) => updateDraft("role", value)} value={draft.role}>
              {roleOptions.map((role) => <option key={role} value={role}>{role}</option>)}
            </NativeSelect>
            <NativeSelect label="Employment status" onChange={(value) => updateDraft("status", value)} value={draft.status}>
              {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
            </NativeSelect>
            <Input aria-label="Shift date" onChange={(event) => updateDraft("shiftDate", event.target.value)} placeholder="YYYY-MM-DD" value={draft.shiftDate} />
            <Input aria-label="Shift name" onChange={(event) => updateDraft("shiftName", event.target.value)} placeholder="Shift name" value={draft.shiftName} />
            <Input aria-label="Outlet access" className="xl:col-span-2" onChange={(event) => updateDraft("outlets", event.target.value)} placeholder="Outlet access, comma separated" value={draft.outlets} />
            <NativeSelect label="Shift status" onChange={(value) => updateDraft("shiftStatus", value)} value={draft.shiftStatus}>
              <option>covered</option>
              <option>needs backup</option>
              <option>open</option>
              <option>closed</option>
              <option>inactive</option>
            </NativeSelect>
            <div className="flex flex-wrap gap-2 xl:col-span-3">
              <Button className="gap-2" onClick={() => void saveStaff()} type="button">
                {draft.id ? <RiSave3Line className="size-4" /> : <RiAddLine className="size-4" />}
                {draft.id ? "Save staff" : "Create staff"}
              </Button>
              <Button className="gap-2" onClick={() => setDraft({ ...emptyDraft, outlets: outletOptions.join(", ") })} type="button" variant="outline">
                <RiRefreshLine className="size-4" />
                All outlets
              </Button>
              <Button onClick={closeStaffForm} type="button" variant="outline">Cancel</Button>
            </div>
            <Textarea
              aria-label="HR notes"
              className="min-h-14 xl:col-span-6"
              onChange={(event) => updateDraft("notes", event.target.value)}
              placeholder="Access reason, onboarding task, approval note"
              value={draft.notes}
            />
          </section>
        </FormDialog>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold">Staff access list</h3>
            <p className="text-sm text-muted-foreground">Each staff record can be edited, activated, deactivated or removed from the live roster.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button className="gap-2" onClick={openCreateStaff} type="button">
              <RiAddLine className="size-4" />
              Create staff
            </Button>
            <Input
              aria-label="Search HR"
              className="h-9 sm:w-72"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search HR"
              value={query}
            />
          </div>
        </div>

        <div className="grid gap-3 md:hidden">
          {filteredRows.map((record) => (
            <div className="rounded-2xl border bg-background p-4" key={`mobile-${record.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{record.fullName}</div>
                  <p className="text-xs text-muted-foreground">{record.role} - {record.outlets.join(", ")}</p>
                </div>
                <Badge className={statusClass(record)} variant="secondary">{record.status}</Badge>
              </div>
              <div className="mt-3 grid gap-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Shift</span><span>{record.shiftName}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Coverage</span><span>{record.shiftStatus}</span></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => editStaff(record)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                <Button onClick={() => void markActive(record)} size="sm" type="button" variant="outline"><RiUserFollowLine className="size-4" /> Active</Button>
                <Button onClick={() => void deactivateStaff(record)} size="sm" type="button" variant="outline"><RiShieldUserLine className="size-4" /> Disable</Button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden rounded-2xl border bg-background md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Staff</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Outlet Access</TableHead>
                <TableHead>Shift</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((record) => (
                <TableRow key={record.id}>
                  <TableCell className="whitespace-normal">
                    <div className="font-medium">{record.fullName}</div>
                    <p className="text-xs text-muted-foreground">{record.phone || "No phone"} - {record.notes || "No notes"}</p>
                  </TableCell>
                  <TableCell className="capitalize">{record.role}</TableCell>
                  <TableCell className="whitespace-normal">{record.outlets.join(", ")}</TableCell>
                  <TableCell className="whitespace-normal">
                    <div>{record.shiftName}</div>
                    <p className="text-xs text-muted-foreground">{record.shiftDate} - {record.shiftStatus}</p>
                  </TableCell>
                  <TableCell><Badge className={statusClass(record)} variant="secondary">{record.status}</Badge></TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button onClick={() => editStaff(record)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                      <Button onClick={() => void markActive(record)} size="sm" type="button" variant="outline">Active</Button>
                      <Button onClick={() => void deactivateStaff(record)} size="sm" type="button" variant="outline">Disable</Button>
                      <Button className="text-destructive" onClick={() => void deleteStaff(record)} size="sm" type="button" variant="outline"><RiDeleteBinLine className="size-4" /></Button>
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
