import "server-only";

import type { AppRole, ApprovalStatus, Json, Profile } from "@/lib/db/types";
import { PermissionError } from "@/lib/onesystem/errors";
import { createServerSupabaseClient, type ServerSupabaseClient } from "@/lib/supabase/server";

export function getSupabaseOrNull(client?: ServerSupabaseClient | null) {
  return client ?? createServerSupabaseClient();
}

export async function getCurrentProfile(profileId?: string, client?: ServerSupabaseClient | null) {
  const supabase = getSupabaseOrNull(client);

  if (!supabase || !profileId) {
    return null;
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", profileId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

export function requireRole(profile: Pick<Profile, "role"> | null, allowedRoles: AppRole[]) {
  if (!profile || !allowedRoles.includes(profile.role)) {
    throw new PermissionError();
  }
}

export async function logActivity(
  action: string,
  ownerTable?: string,
  ownerId?: string,
  metadata: Record<string, Json> = {},
  actorId?: string,
  client?: ServerSupabaseClient | null
) {
  const supabase = getSupabaseOrNull(client);

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("activity_logs")
    .insert({
      actor_id: actorId,
      action,
      owner_table: ownerTable,
      owner_id: ownerId,
      metadata
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function requestApproval(
  ownerTable: string,
  ownerId: string,
  requestedBy?: string,
  client?: ServerSupabaseClient | null
) {
  const supabase = getSupabaseOrNull(client);

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("approvals")
    .insert({
      owner_table: ownerTable,
      owner_id: ownerId,
      requested_by: requestedBy,
      status: "pending"
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  await logActivity("approval.requested", ownerTable, ownerId, { approvalId: data.id }, requestedBy, supabase);

  return data;
}

export async function approveRecord(
  approvalId: string,
  decision: Extract<ApprovalStatus, "approved" | "rejected">,
  notes?: string,
  decidedBy?: string,
  client?: ServerSupabaseClient | null
) {
  const supabase = getSupabaseOrNull(client);

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("approvals")
    .update({
      status: decision,
      decided_by: decidedBy,
      decided_at: new Date().toISOString(),
      notes
    })
    .eq("id", approvalId)
    .select()
    .single();

  if (error) {
    throw error;
  }

  await logActivity(`approval.${decision}`, data.owner_table, data.owner_id, { approvalId }, decidedBy, supabase);

  return data;
}

export async function uploadAttachment(
  ownerTable: string,
  ownerId: string,
  fileName: string,
  storagePath: string,
  fileType?: string,
  uploadedBy?: string,
  client?: ServerSupabaseClient | null
) {
  const supabase = getSupabaseOrNull(client);

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("attachments")
    .insert({
      owner_table: ownerTable,
      owner_id: ownerId,
      file_name: fileName,
      storage_path: storagePath,
      file_type: fileType,
      uploaded_by: uploadedBy
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  await logActivity("attachment.uploaded", ownerTable, ownerId, { attachmentId: String(data.id) }, uploadedBy, supabase);

  return data;
}
