"use client";

import type { Session } from "@supabase/supabase-js";

import type { AppRole } from "@/lib/db/types";
import type { BrowserSupabaseClient } from "@/lib/supabase/browser";

function profileNameFromSession(session: Session) {
  const metadataName = session.user.user_metadata?.full_name;

  if (typeof metadataName === "string" && metadataName.trim()) {
    return metadataName.trim();
  }

  return session.user.email?.split("@")[0] || "Atlas Maison user";
}

export async function ensureBrowserProfile(client: BrowserSupabaseClient, session: Session) {
  const { data: existingProfile, error: profileError } = await client
    .from("profiles")
    .select("id")
    .eq("id", session.user.id)
    .maybeSingle();

  if (profileError || existingProfile) {
    return;
  }

  const { count } = await client
    .from("profiles")
    .select("*", { count: "exact", head: true });
  const role: AppRole = count === 0 ? "owner" : "staff";

  await client
    .from("profiles")
    .insert({
      id: session.user.id,
      full_name: profileNameFromSession(session),
      role,
      phone: null,
      active: true
    });
}
