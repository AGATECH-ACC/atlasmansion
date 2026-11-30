"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

export function ChangePasswordForm({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);
  const [nonce, setNonce] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  function clearFields() {
    setCurrentPassword(""); setPassword(""); setConfirmation("");
    setNonce(""); setNeedsCode(false); setShowPasswords(false);
  }

  function setPending(value: boolean) {
    pending.current = value; setBusy(value); onBusyChange(value);
  }

  async function sendCode() {
    const client = createBrowserSupabaseClient();
    if (!client || pending.current) return;
    setPending(true); setError(""); setNotice("");
    try {
      const { error } = await client.auth.reauthenticate();
      if (error) { setError(error.message); return; }
      setNotice("Verification code sent. Check the email or phone linked to your account.");
    } catch { setError("Could not send the verification code. Check your connection and try again."); }
    finally { setPending(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    setError(""); setNotice("");
    if (!currentPassword) { setError("Enter your current password."); return; }
    if (password.length < 8) { setError("Use at least 8 characters for your new password."); return; }
    if (password !== confirmation) { setError("The new passwords do not match."); return; }
    if (password === currentPassword) { setError("Choose a different password from your current password."); return; }
    if (needsCode && !nonce.trim()) { setError("Enter your verification code, or request a new code below."); return; }
    const client = createBrowserSupabaseClient();
    if (!client) { setError("Authentication is unavailable. Please reload and try again."); return; }
    setPending(true);
    try {
      const { data, error } = await client.auth.updateUser({
        current_password: currentPassword, password,
        ...(needsCode ? { nonce: nonce.trim() } : {})
      });
      if (error) {
        if (["reauthentication_needed", "reauth_nonce_missing", "reauthentication_not_valid"].includes(error.code ?? "")) {
          setNeedsCode(true);
          setError(error.code === "reauthentication_not_valid"
            ? "That verification code is invalid or expired. Request a new code and try again."
            : "Verify your account before changing your password. Request a code below.");
        } else if (["session_not_found", "session_expired", "bad_jwt", "refresh_token_not_found"].includes(error.code ?? "")) {
          setError("Your session has expired. Sign in again, then change your password.");
        } else if (error.name === "AuthRetryableFetchError") {
          setError("Could not change your password. Check your connection and try again.");
        } else if (error.code === "invalid_credentials") {
          setError("Your current password is incorrect. Please try again.");
        } else { setError(error.message); }
        return;
      }
      if (!data.user) { setError("The password change could not be confirmed. Please try again."); return; }
      clearFields(); setOpen(false);
      setNotice("Password changed successfully. Use your new password the next time you sign in.");
    } catch { setError("Could not change your password. Check your connection and try again."); }
    finally { setPending(false); }
  }

  return <section className="mt-5 border-t pt-5" aria-label="Password settings">
    {notice ? <p role="status" className="mb-4 text-sm text-emerald-700 dark:text-emerald-400">{notice}</p> : null}
    {!open ? <Button className="min-h-11 w-full" variant="outline" onClick={() => { setOpen(true); setNotice(""); setError(""); }}>Change password</Button> :
      <form onSubmit={submit} className="grid gap-4" aria-label="Change password" noValidate>
        <div><h3 className="font-semibold">Change password</h3><p id="password-help" className="mt-1 text-sm text-muted-foreground">Use at least 8 characters. Choose a password you do not use elsewhere.</p></div>
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          <label className="grid gap-2 text-sm">Current password<Input className="min-h-11" type={showPasswords ? "text" : "password"} autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} required /></label>
          <label className="grid gap-2 text-sm">New password<Input className="min-h-11" type={showPasswords ? "text" : "password"} autoComplete="new-password" aria-describedby="password-help" value={password} onChange={event => setPassword(event.target.value)} required /></label>
          <label className="grid gap-2 text-sm">Confirm new password<Input className="min-h-11" type={showPasswords ? "text" : "password"} autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} required /></label>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input className="size-4 accent-primary" type="checkbox" checked={showPasswords} onChange={event => setShowPasswords(event.target.checked)} />Show passwords</label>
          {needsCode ? <div className="grid gap-3 rounded-2xl border p-3">
            <label className="grid gap-2 text-sm">Verification code<Input className="min-h-11" autoComplete="one-time-code" value={nonce} onChange={event => setNonce(event.target.value)} required /></label>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void sendCode()}>Send verification code</Button>
          </div> : null}
        </fieldset>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={() => { clearFields(); setOpen(false); setError(""); setNotice(""); }}>Cancel</Button>
          <Button type="submit" className="min-h-11" disabled={busy}>{busy ? "Please wait..." : "Update password"}</Button>
        </div>
      </form>}
  </section>;
}
