"use client";

import type { Session } from "@supabase/supabase-js";

import type { ErpRouteRecord } from "@/data/erp-routes";
import type { ErpRouteRecordRow } from "@/lib/db/types";
import type { BrowserSupabaseClient } from "@/lib/supabase/browser";

export type EditableErpRecord = ErpRouteRecord & {
  updatedAt?: string;
  source?: "seed" | "admin";
};

export type ErpRecordSyncResult = {
  ok: boolean;
  status: string;
};

export const ERP_RECORDS_CHANGE_EVENT = "atlas-erp-records-change";
export const ERP_RECORDS_STORAGE_PREFIX = "atlas-maison-erp-records:";

export function erpRecordsStorageKey(route: string) {
  return `${ERP_RECORDS_STORAGE_PREFIX}${route}`;
}

export function makeErpRecordId(route: string) {
  const prefix = route === "/" ? "COMMAND" : route.replaceAll("/", "-").replace(/^-/, "").toUpperCase();

  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `${prefix}-${Date.now().toString(36)}`;
}

export function normalizeErpRecord(record: Partial<EditableErpRecord>, fallbackId: string): EditableErpRecord {
  return {
    id: String(record.id || fallbackId),
    title: String(record.title || "Untitled record"),
    subtitle: String(record.subtitle || "No details entered"),
    status: String(record.status || "Draft"),
    owner: String(record.owner || "Manager"),
    nextAction: String(record.nextAction || "Review"),
    editableBy: String(record.editableBy || "Manager"),
    lockState: String(record.lockState || "Draft editable"),
    amount: record.amount ? String(record.amount) : "",
    updatedAt: record.updatedAt ? String(record.updatedAt) : new Date().toISOString(),
    source: record.source === "admin" ? "admin" : "seed"
  };
}

export function normalizeErpRecords(records: Partial<EditableErpRecord>[]) {
  return records.map((record, index) => normalizeErpRecord(record, `ERP-${index + 1}`));
}

export function loadLocalErpRecords(route: string, seedRecords: ErpRouteRecord[]) {
  if (typeof window === "undefined") {
    return normalizeErpRecords(seedRecords);
  }

  const raw = window.localStorage.getItem(erpRecordsStorageKey(route));

  if (!raw) {
    return normalizeErpRecords(seedRecords);
  }

  try {
    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      return normalizeErpRecords(seedRecords);
    }

    return normalizeErpRecords(parsed);
  } catch {
    return normalizeErpRecords(seedRecords);
  }
}

export function saveLocalErpRecords(route: string, records: EditableErpRecord[]) {
  if (typeof window === "undefined") return;

  window.localStorage.setItem(erpRecordsStorageKey(route), JSON.stringify(records));
  window.dispatchEvent(new CustomEvent(ERP_RECORDS_CHANGE_EVENT, { detail: { route, records } }));
}

export async function getSupabaseSession(client: BrowserSupabaseClient): Promise<Session | null> {
  const { data, error } = await client.auth.getSession();

  if (error) {
    return null;
  }

  return data.session ?? null;
}

export async function loadSupabaseRouteRecords(
  client: BrowserSupabaseClient,
  route: string
): Promise<{ records: EditableErpRecord[] | null; error: string | null }> {
  const { data, error } = await client
    .from("erp_route_records")
    .select("*")
    .eq("route", route)
    .order("updated_at", { ascending: false });

  if (error) {
    return { records: null, error: error.message };
  }

  return { records: (data ?? []).map(erpRowToRecord), error: null };
}

export async function loadSupabaseAllRouteRecords(
  client: BrowserSupabaseClient
): Promise<{ recordsByRoute: Record<string, EditableErpRecord[]> | null; error: string | null }> {
  const { data, error } = await client
    .from("erp_route_records")
    .select("*")
    .order("updated_at", { ascending: false });

  if (error) {
    return { recordsByRoute: null, error: error.message };
  }

  const recordsByRoute = (data ?? []).reduce<Record<string, EditableErpRecord[]>>((accumulator, row) => {
    accumulator[row.route] ??= [];
    accumulator[row.route].push(erpRowToRecord(row));
    return accumulator;
  }, {});

  return { recordsByRoute, error: null };
}

export async function upsertSupabaseErpRecord(
  client: BrowserSupabaseClient,
  route: string,
  record: EditableErpRecord,
  sourceTables: string[]
): Promise<ErpRecordSyncResult> {
  const normalized = normalizeErpRecord(record, makeErpRecordId(route));
  const payload: Partial<ErpRouteRecordRow> = {
    route,
    record_key: normalized.id,
    title: normalized.title,
    subtitle: normalized.subtitle,
    status: normalized.status,
    owner: normalized.owner,
    next_action: normalized.nextAction,
    editable_by: normalized.editableBy,
    lock_state: normalized.lockState,
    amount: normalized.amount ?? "",
    source: normalized.source ?? "admin",
    source_tables: sourceTables,
    metadata: {
      editableBy: normalized.editableBy,
      lockState: normalized.lockState
    },
    updated_at: new Date().toISOString()
  };

  const { error } = await client
    .from("erp_route_records")
    .upsert(payload, { onConflict: "route,record_key" });

  if (error) {
    return { ok: false, status: `Supabase sync failed: ${error.message}` };
  }

  return { ok: true, status: "Synced to Supabase." };
}

export async function deleteSupabaseErpRecord(client: BrowserSupabaseClient, recordId: string): Promise<ErpRecordSyncResult> {
  const { error } = await client
    .from("erp_route_records")
    .delete()
    .eq("record_key", recordId);

  if (error) {
    return { ok: false, status: `Supabase delete failed: ${error.message}` };
  }

  return { ok: true, status: "Deleted from Supabase." };
}

export async function logSupabaseErpRecordAction(
  client: BrowserSupabaseClient,
  route: string,
  action: string,
  record: EditableErpRecord,
  sourceTables: string[]
) {
  await client
    .from("activity_logs")
    .insert({
      action: `erp_route_record.${action}`,
      owner_table: "erp_route_records",
      owner_id: null,
      metadata: {
        route,
        recordId: record.id,
        title: record.title,
        status: record.status,
        sourceTables
      }
    });
}

function erpRowToRecord(row: ErpRouteRecordRow): EditableErpRecord {
  return normalizeErpRecord({
    id: row.record_key,
    title: row.title,
    subtitle: row.subtitle,
    status: row.status,
    owner: row.owner,
    nextAction: row.next_action,
    editableBy: row.editable_by,
    lockState: row.lock_state,
    amount: row.amount,
    updatedAt: row.updated_at,
    source: row.source === "seed" ? "seed" : "admin"
  }, row.record_key);
}
