"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/db/types";
import { getPublicSupabaseEnv, hasPublicSupabaseEnv } from "@/lib/supabase/env";

export const ATLAS_DB_SCHEMA = "atlas" as const;

export type BrowserSupabaseClient = SupabaseClient<Database, typeof ATLAS_DB_SCHEMA>;

let browserSupabaseClient: BrowserSupabaseClient | null = null;

export function hasBrowserSupabaseEnv() {
  return hasPublicSupabaseEnv();
}

export function createBrowserSupabaseClient() {
  const env = getPublicSupabaseEnv();
  if (!env) {
    return null;
  }

  browserSupabaseClient ??= createClient<Database, typeof ATLAS_DB_SCHEMA>(
    env.url,
    env.key,
    {
      db: {
        schema: ATLAS_DB_SCHEMA
      },
      auth: {
        persistSession: true,
        autoRefreshToken: true
      }
    }
  );

  return browserSupabaseClient;
}
