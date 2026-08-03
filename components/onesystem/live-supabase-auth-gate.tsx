"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { RiLoginCircleLine } from "@remixicon/react";
import type { Session } from "@supabase/supabase-js";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";

export function LiveSupabaseAuthGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const supabaseReady = hasBrowserSupabaseEnv();

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setReady(true);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setReady(true);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  if (supabaseReady && ready && session) {
    return <>{children}</>;
  }

  const title = supabaseReady ? "Live Supabase sign-in required" : "Supabase environment required";
  const description = supabaseReady
    ? "Sign in before opening ERP workspaces so every edit, delete and dashboard total comes from the live Supabase database."
    : "Set the Supabase URL and public anon or publishable key before using the ERP workspaces. Local-only ERP edits are disabled for production data integrity.";

  return (
    <Card className="rounded-[1.75rem]" data-testid="live-supabase-auth-gate">
      <CardHeader className="gap-4">
        <div>
          <CardTitle className="text-2xl font-semibold">{ready ? title : "Checking live Supabase session"}</CardTitle>
          <CardDescription className="mt-2 max-w-2xl text-base">
            {ready ? description : "Verifying the current browser session before loading editable business data."}
          </CardDescription>
        </div>
        {supabaseReady ? (
          <Button asChild className="w-fit">
            <Link href="/login">
              <RiLoginCircleLine data-icon="inline-start" />
              Sign in
            </Link>
          </Button>
        ) : null}
      </CardHeader>
    </Card>
  );
}
