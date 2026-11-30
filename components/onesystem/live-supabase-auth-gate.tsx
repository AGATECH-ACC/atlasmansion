"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";

export function LiveSupabaseAuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const supabaseReady = hasBrowserSupabaseEnv();
  const signedIn = Boolean(session);

  // Hash destinations mount only after the session check releases the content.
  useEffect(() => {
    if (!ready || !signedIn || !window.location.hash) return;
    try {
      document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView({ block: "start" });
    } catch {
      // Ignore malformed URL fragments without interrupting the workspace.
    }
  }, [ready, signedIn]);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setReady(true);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      const nextSession = data.session ?? null;

      setSession(nextSession);
      setReady(true);

      if (!nextSession) {
        router.replace("/login");
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setReady(true);

      if (!nextSession) {
        router.replace("/login");
      }
    });

    return () => listener.subscription.unsubscribe();
  }, [router]);

  if (supabaseReady && ready && session) {
    return <>{children}</>;
  }

  const title = supabaseReady ? "Opening sign-in" : "Supabase environment required";
  const description = supabaseReady
    ? "Redirecting to the secure sign-in page before loading the ERP workspace."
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
      </CardHeader>
    </Card>
  );
}
