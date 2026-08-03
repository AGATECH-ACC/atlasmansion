"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RiLoginCircleLine, RiLogoutCircleLine } from "@remixicon/react";
import type { Session } from "@supabase/supabase-js";

import { Button } from "@/components/ui/button";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";
import { ensureBrowserProfile } from "@/lib/supabase/profile-bootstrap";

export function AuthSessionControl() {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const supabaseReady = hasBrowserSupabaseEnv();

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setReady(true);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      if (data.session) {
        void ensureBrowserProfile(supabase, data.session);
      }
      setReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        void ensureBrowserProfile(supabase, nextSession);
      }
      setReady(true);
      router.refresh();
    });

    return () => listener.subscription.unsubscribe();
  }, [router]);

  async function signOut() {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    setBusy(true);
    await supabase.auth.signOut({ scope: "local" });
    setBusy(false);
    setSession(null);
    router.refresh();
  }

  if (!supabaseReady) {
    return (
      <div className="rounded-lg border border-sidebar-border bg-sidebar-accent/40 p-3 text-xs text-sidebar-foreground/75">
        Supabase env missing
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="rounded-lg border border-sidebar-border bg-sidebar-accent/40 p-3 text-xs text-sidebar-foreground/75">
        Checking session...
      </div>
    );
  }

  if (!session) {
    return (
      <div className="grid gap-2 rounded-lg border border-sidebar-border bg-sidebar-accent/40 p-3 text-xs text-sidebar-foreground/75">
        <div className="font-medium text-sidebar-foreground">Live sync off</div>
        <Button asChild size="sm" variant="outline">
          <Link href="/login">
            <RiLoginCircleLine data-icon="inline-start" />
            Sign in
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-2 rounded-lg border border-sidebar-border bg-sidebar-accent/40 p-3 text-xs text-sidebar-foreground/75">
      <div className="font-medium text-sidebar-foreground">Live sync on</div>
      <div className="truncate">{session.user.email}</div>
      <Button disabled={busy} onClick={signOut} size="sm" type="button" variant="outline">
        <RiLogoutCircleLine data-icon="inline-start" />
        Sign out
      </Button>
    </div>
  );
}
