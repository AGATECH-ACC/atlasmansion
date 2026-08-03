import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/db/types";
import { getPublicSupabaseEnv, hasPublicSupabaseEnv } from "@/lib/supabase/env";

export const ATLAS_DB_SCHEMA = "atlas" as const;

export type ServerSupabaseClient = SupabaseClient<Database, typeof ATLAS_DB_SCHEMA>;

export function hasSupabaseEnv() {
  return hasPublicSupabaseEnv();
}

export function createServerSupabaseClient() {
  const env = getPublicSupabaseEnv();
  if (!env) {
    return null;
  }

  return createClient<Database, typeof ATLAS_DB_SCHEMA>(
    env.url,
    env.key,
    {
      db: {
        schema: ATLAS_DB_SCHEMA
      },
      auth: {
        persistSession: false
      }
    }
  );
}
