import "server-only";

import { roles } from "@/data/onesystem";
import type { AppRole } from "@/lib/db/types";
import { staffProfileSchema } from "@/lib/input/validation";
import { createServerSupabaseClient, type ServerSupabaseClient } from "@/lib/supabase/server";

export async function getHRDashboard(client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) {
    return {
      source: "static" as const,
      roles,
      staffCount: roles.reduce((sum, role) => sum + role.people.length, 0),
      pendingReviews: 1
    };
  }

  const [{ data: profiles }, { data: shifts }] = await Promise.all([
    supabase.from("profiles").select("*").eq("active", true),
    supabase.from("outlet_shifts").select("*").order("shift_date", { ascending: false }).limit(20)
  ]);

  return {
    source: "supabase" as const,
    profiles: profiles ?? [],
    shifts: shifts ?? [],
    staffCount: profiles?.length ?? 0,
    pendingReviews: shifts?.filter((shift) => shift.status !== "closed").length ?? 0
  };
}

export async function inviteStaffProfile(input: unknown, client?: ServerSupabaseClient | null) {
  const parsed = staffProfileSchema.parse(input);
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return parsed;

  const { data, error } = await supabase
    .from("profiles")
    .insert({
      full_name: parsed.fullName,
      role: parsed.role,
      phone: parsed.phone,
      active: true
    })
    .select()
    .single();

  if (error) throw error;

  if (parsed.outletIds.length) {
    await assignOutletAccess(data.id, parsed.outletIds, supabase);
  }

  return data;
}

export async function assignRole(profileId: string, role: AppRole, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { profileId, role };

  const { data, error } = await supabase.from("profiles").update({ role }).eq("id", profileId).select().single();
  if (error) throw error;
  return data;
}

export async function assignOutletAccess(profileId: string, outletIds: string[], client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { profileId, outletIds };

  await supabase.from("staff_outlet_access").delete().eq("profile_id", profileId);
  const { data, error } = await supabase
    .from("staff_outlet_access")
    .insert(outletIds.map((outletId) => ({ profile_id: profileId, outlet_id: outletId })))
    .select();

  if (error) throw error;
  return data ?? [];
}

export async function createOutletShift(input: Record<string, unknown>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { ...input, status: "open" };
  const { data, error } = await supabase.from("outlet_shifts").insert({ ...input, status: "open" }).select().single();
  if (error) throw error;
  return data;
}

export async function closeOutletShift(shiftId: string, closedBy?: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase.from("outlet_shifts").update({ status: "closed", closed_by: closedBy }).eq("id", shiftId).select().single();
  if (error) throw error;
  return data;
}
