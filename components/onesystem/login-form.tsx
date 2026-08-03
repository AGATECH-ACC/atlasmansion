"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RiArrowRightLine, RiLockLine } from "@remixicon/react";
import type { Session } from "@supabase/supabase-js";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { activeClient } from "@/data/onesystem";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";
import { ensureBrowserProfile } from "@/lib/supabase/profile-bootstrap";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState("Sign in to activate live Supabase ERP data.");
  const [busy, setBusy] = useState(false);
  const supabaseReady = hasBrowserSupabaseEnv();

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setStatus("Supabase environment is missing.");
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      if (data.session) {
        void ensureBrowserProfile(supabase, data.session);
        setStatus("You are signed in. Live ERP sync is active in this browser.");
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        void ensureBrowserProfile(supabase, nextSession);
        setStatus("You are signed in. Live ERP sync is active in this browser.");
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setStatus("Supabase environment is missing.");
      return;
    }

    setBusy(true);
    setStatus("Checking Supabase credentials...");

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    });

    setBusy(false);

    if (error) {
      setStatus(error.message);
      return;
    }

    if (data.session) {
      await ensureBrowserProfile(supabase, data.session);
    }

    setSession(data.session ?? null);
    setStatus("Signed in. Opening the ERP dashboard...");
    router.push("/");
    router.refresh();
  }

  async function handleSignOut() {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    setBusy(true);
    await supabase.auth.signOut({ scope: "local" });
    setBusy(false);
    setSession(null);
    setStatus("Signed out from this browser.");
    router.refresh();
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#eef0ef] p-4">
      <Card className="w-full max-w-md rounded-[1.75rem]">
        <CardHeader>
          <Badge className="mb-4 w-fit">{activeClient.platformName}</Badge>
          <CardTitle className="text-3xl">Sign in</CardTitle>
          <CardDescription>
            Access {activeClient.businessName} and turn on live Supabase reads, writes, approvals and dashboard totals.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {session ? (
            <div className="grid gap-3 rounded-2xl bg-muted/50 p-4" data-testid="signed-in-panel">
              <div className="text-sm font-medium">Signed in as</div>
              <div className="break-all text-sm text-muted-foreground">{session.user.email}</div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => router.push("/")} type="button">
                  <RiArrowRightLine data-icon="inline-start" />
                  Open ERP
                </Button>
                <Button disabled={busy} onClick={handleSignOut} type="button" variant="outline">
                  Sign out
                </Button>
              </div>
            </div>
          ) : (
            <form className="grid gap-4" data-testid="supabase-login-form" onSubmit={handleSubmit}>
              <label className="grid gap-2 text-sm font-medium">
                Email
                <Input
                  autoComplete="email"
                  disabled={!supabaseReady || busy}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="owner@atlasmaison.my"
                  required
                  type="email"
                  value={email}
                />
              </label>
              <label className="grid gap-2 text-sm font-medium">
                Password
                <Input
                  autoComplete="current-password"
                  disabled={!supabaseReady || busy}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Password"
                  required
                  type="password"
                  value={password}
                />
              </label>
              <Button disabled={!supabaseReady || busy} type="submit">
                <RiLockLine data-icon="inline-start" />
                {busy ? "Signing in..." : "Continue"}
              </Button>
            </form>
          )}
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {status}
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
