"use client";

import { FormEvent, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { RiArrowRightLine, RiErrorWarningLine, RiLockLine, RiShieldCheckLine } from "@remixicon/react";
import type { Session } from "@supabase/supabase-js";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { activeClient } from "@/data/onesystem";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";
import { ensureBrowserProfile } from "@/lib/supabase/profile-bootstrap";

async function withSignInTimeout<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Sign-in is taking too long. Check your connection and try again.")), 20_000);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function signInErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (/invalid login credentials/i.test(message)) return "Incorrect email or password. Please try again.";
  if (/fetch|network|load failed/i.test(message)) return "Cannot reach the sign-in service. Check your connection and try again.";
  return message || "Unable to sign in. Please try again.";
}

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState("Enter your account details to continue.");
  const [busy, setBusy] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const supabaseReady = hasBrowserSupabaseEnv();

  useEffect(() => {
    setHydrated(true);
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setErrorMessage("The sign-in service is not configured yet. Please contact your administrator.");
      return;
    }

    withSignInTimeout(supabase.auth.getSession()).then(({ data, error }) => {
      if (error) throw error;
      setSession(data.session ?? null);
      if (data.session) {
        void ensureBrowserProfile(supabase, data.session).catch(() => {});
        setStatus("You are signed in. Your workspace is ready.");
      }
    }).catch((error: unknown) => setErrorMessage(signInErrorMessage(error)));

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        setErrorMessage(null);
        setStatus("You are signed in. Your workspace is ready.");
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !hydrated) return;

    setBusy(true);
    setErrorMessage(null);
    setStatus("Checking your account details...");

    try {
      const supabase = createBrowserSupabaseClient();
      if (!supabase) throw new Error("The sign-in service is not configured yet. Please contact your administrator.");
      const { data, error } = await withSignInTimeout(supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      }));
      if (error) throw error;
      if (!data.session) throw new Error("Sign-in did not complete. Please try again.");

      setSession(data.session);
      // Profile setup must not keep a successful sign-in on this page.
      void ensureBrowserProfile(supabase, data.session).catch(() => {});
      setStatus("Signed in. Opening your workspace...");
      router.push("/company-dashboard");
      router.refresh();
    } catch (error) {
      setErrorMessage(signInErrorMessage(error));
      setStatus("Please try signing in again.");
    } finally {
      setBusy(false);
    }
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
    <main className="flex min-h-screen items-center justify-center bg-[#f8f3f2] p-4 sm:p-6 lg:p-10">
      <Card className="w-full max-w-5xl gap-0 overflow-hidden rounded-[2rem] py-0 shadow-[0_24px_80px_rgba(25,31,30,0.10)] ring-1 ring-foreground/10">
        <div className="grid lg:min-h-[640px] lg:grid-cols-[0.9fr_1.1fr]">
          <section className="flex flex-col justify-between bg-[#8f171f] p-7 text-[#fff8f2] sm:p-10 lg:p-12">
            <div className="flex items-center gap-3">
              <div className="grid size-12 place-items-center overflow-hidden rounded-full bg-white shadow-sm ring-1 ring-white/30">
                <Image
                  alt=""
                  className="size-full object-cover"
                  height={52}
                  priority
                  src="/brand/atlas-maison-mark.png"
                  width={52}
                />
              </div>
              <div>
                <p className="font-heading text-base font-semibold">{activeClient.businessName}</p>
                <p className="text-xs text-[#e8cabb]">{activeClient.platformName}</p>
              </div>
            </div>

            <div className="max-w-md py-10 lg:py-0">
              <Badge className="mb-6 bg-white/10 text-[#fff8f2] ring-1 ring-white/15 hover:bg-white/10">
                Private workspace
              </Badge>
              <h1 className="max-w-sm font-heading text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">
                Your business, all in one place.
              </h1>
              <p className="mt-5 max-w-sm text-sm leading-6 text-[#e8cabb] sm:text-base sm:leading-7">
                Keep sales, operations, finance and your team aligned from one clear workspace.
              </p>
            </div>

            <p className="text-xs text-[#cda997]">Designed for confident everyday decisions.</p>
          </section>

          <section className="flex items-center bg-card px-6 py-10 sm:px-10 lg:px-14">
            <div className="mx-auto w-full max-w-md">
              <CardHeader className="px-0 pb-8">
                <div className="mb-4 grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
                  <RiLockLine className="size-5" />
                </div>
                <CardTitle className="text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">Welcome back</CardTitle>
                <CardDescription className="max-w-sm text-base leading-6">
                  Sign in to continue to {activeClient.businessName}.
                </CardDescription>
              </CardHeader>

              <CardContent className="grid gap-5 px-0">
                {session ? (
                  <div className="grid gap-4 rounded-2xl border border-border bg-muted/35 p-5" data-testid="signed-in-panel">
                    <div className="flex items-center gap-3">
                      <div className="grid size-10 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                        <RiShieldCheckLine className="size-5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold">Signed in as</div>
                        <div className="break-all text-sm text-muted-foreground">{session.user.email}</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button className="h-11 rounded-xl px-5" onClick={() => router.push("/company-dashboard")} type="button">
                        Open workspace
                        <RiArrowRightLine data-icon="inline-end" />
                      </Button>
                      <Button className="h-11 rounded-xl px-5" disabled={busy} onClick={handleSignOut} type="button" variant="outline">
                        Sign out
                      </Button>
                    </div>
                  </div>
                ) : (
                  <form className="grid gap-5" data-testid="supabase-login-form" onSubmit={handleSubmit}>
                    <label className="grid gap-2 text-sm font-medium">
                      Email address
                      <Input
                        autoComplete="email"
                        className="h-12 rounded-xl bg-muted/35 px-4 text-base shadow-none placeholder:text-muted-foreground/55"
                        disabled={!hydrated || !supabaseReady || busy}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="name@company.com"
                        required
                        type="email"
                        value={email}
                      />
                    </label>
                    <label className="grid gap-2 text-sm font-medium">
                      Password
                      <Input
                        autoComplete="current-password"
                        className="h-12 rounded-xl bg-muted/35 px-4 text-base shadow-none placeholder:text-muted-foreground/55"
                        disabled={!hydrated || !supabaseReady || busy}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="Enter your password"
                        required
                        type="password"
                        value={password}
                      />
                    </label>
                    <Button className="mt-1 h-12 rounded-xl px-5 text-base" disabled={!hydrated || !supabaseReady || busy} type="submit">
                      {!hydrated ? "Loading sign-in..." : busy ? "Signing in..." : "Continue to workspace"}
                      <RiArrowRightLine data-icon="inline-end" />
                    </Button>
                  </form>
                )}

                {errorMessage ? (
                  <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                    <RiErrorWarningLine aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                    <div>
                      <p className="font-semibold">Unable to sign in</p>
                      <p className="mt-1">{errorMessage}</p>
                    </div>
                  </div>
                ) : null}
                <noscript><p role="alert">JavaScript is required to sign in. Enable JavaScript and reload this page.</p></noscript>

                <div className="flex items-start gap-2 border-t border-border pt-5 text-sm text-muted-foreground">
                  <RiShieldCheckLine className="mt-0.5 size-4 shrink-0 text-primary" />
                  <p aria-live="polite">{status}</p>
                </div>
              </CardContent>
            </div>
          </section>
        </div>
      </Card>
    </main>
  );
}
