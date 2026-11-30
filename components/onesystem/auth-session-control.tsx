"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RiArrowDownSLine, RiLogoutCircleLine, RiUserLine } from "@remixicon/react";
import type { Session } from "@supabase/supabase-js";
import type { Profile } from "@/lib/db/types";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { FormDialog } from "@/components/onesystem/form-dialog";
import { ChangePasswordForm } from "@/components/onesystem/change-password-form";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";

export function AuthSessionControl() {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const client = createBrowserSupabaseClient();
    if (!client) { setReady(true); return; }
    let active = true;
    client.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      setSession(data.session ?? null); setReady(true);
      if (error) setActionError("Your session could not be loaded. Please sign in again.");
    }).catch(() => { if (active) { setReady(true); setActionError("Your session could not be loaded. Please sign in again."); } });
    const { data } = client.auth.onAuthStateChange((_event, next) => { if (active) { setSession(next); setReady(true); } });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    setProfile(null); setProfileError("");
    if (!session) return;
    const client = createBrowserSupabaseClient();
    if (!client) return;
    let active = true; setProfileLoading(true);
    client.from("profiles").select("id,full_name,role,phone,active,created_at").eq("id", session.user.id).maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        setProfile(data); setProfileLoading(false);
        if (error || !data) setProfileError("Your profile details are unavailable. You can retry or contact your workspace administrator.");
      }, () => { if (active) { setProfileLoading(false); setProfileError("Your profile could not be loaded. Please check your connection and retry."); } });
    return () => { active = false; };
  }, [session?.user.id, retry]);

  async function signOut() {
    const client = createBrowserSupabaseClient(); if (!client || busy) return;
    setBusy(true); setActionError("");
    try {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
      setProfileOpen(false); setSession(null); router.replace("/login"); router.refresh();
    } catch { setActionError("Sign out failed. Please try again."); setProfileOpen(true); }
    finally { setBusy(false); }
  }

  const name = profile?.full_name || session?.user.email?.split("@")[0] || "Your account";
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  const role = profile?.role ? profile.role[0].toUpperCase() + profile.role.slice(1) : "Profile";
  const dateLabel = (value?: string) => value ? new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(value)) : "Not available";

  if (!hasBrowserSupabaseEnv()) return <span className="text-xs text-muted-foreground">Offline workspace</span>;
  if (!ready) return <Button aria-label="Loading account" className="size-11 rounded-full" disabled variant="outline"><RiUserLine /></Button>;
  if (!session) return <Button className="min-h-11" asChild variant="outline"><Link href="/login">Sign in</Link></Button>;

  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button aria-label={`Account menu for ${name}`} variant="ghost" className="h-11 max-w-56 gap-2 rounded-full px-1.5 sm:pr-3">
          <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{initials}</span>
          <span className="hidden min-w-0 text-left sm:block"><span className="block truncate text-sm font-medium">{name}</span><span className="block text-xs text-muted-foreground">{role}</span></span>
          <RiArrowDownSLine className="hidden size-4 sm:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-1.5rem)] bg-popover">
        <DropdownMenuLabel><span className="block break-words font-semibold">{name}</span><span className="mt-1 block break-all text-xs font-normal text-muted-foreground">{session.user.email}</span></DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setProfileOpen(true)}><RiUserLine />View profile</DropdownMenuItem>
        <DropdownMenuItem disabled={busy} onSelect={() => void signOut()}><RiLogoutCircleLine />{busy ? "Signing out..." : "Sign out"}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <FormDialog open={profileOpen} onClose={() => { if (!passwordBusy) setProfileOpen(false); }} closeLabel="Close profile" title="Your profile" description="Your signed-in workspace account and access details." widthClassName="max-w-lg">
      <div className="flex items-center gap-3"><span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xl font-semibold text-primary" aria-hidden="true">{initials}</span><div className="min-w-0"><p className="break-words text-lg font-semibold">{name}</p><p className="break-all text-sm text-muted-foreground">{session.user.email}</p></div></div>
      {profileLoading ? <p role="status" className="mt-5 text-sm">Loading your profile...</p> : null}
      {profileError ? <div className="mt-5 grid gap-3"><p role="alert" className="text-sm text-destructive">{profileError}</p><Button variant="outline" onClick={() => setRetry(n => n + 1)}>Retry profile</Button></div> : null}
      {profile ? <dl className="mt-5 grid grid-cols-2 gap-4 rounded-2xl border bg-card p-4 text-sm">
        {[['Access level', role], ['Account status', profile.active ? 'Active' : 'Inactive'], ['Phone', profile.phone || 'Not provided'], ['Member since', dateLabel(profile.created_at)], ['Last sign-in', dateLabel(session.user.last_sign_in_at)]].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-medium">{value}</dd></div>)}
      </dl> : null}
      {profileOpen ? <ChangePasswordForm onBusyChange={setPasswordBusy} /> : null}
      {actionError ? <p role="alert" className="mt-4 text-sm text-destructive">{actionError}</p> : null}
      <div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={passwordBusy} onClick={() => setProfileOpen(false)}>Close</Button><Button variant="outline" disabled={busy || passwordBusy} onClick={() => void signOut()}><RiLogoutCircleLine />{busy ? "Signing out..." : "Sign out"}</Button></div>
    </FormDialog>
  </>;
}
