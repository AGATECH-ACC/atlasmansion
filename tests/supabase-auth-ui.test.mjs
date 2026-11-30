import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const loginPageSource = readFileSync("app/(auth)/login/page.tsx", "utf8");
const loginFormSource = readFileSync("components/onesystem/login-form.tsx", "utf8");
const authControlSource = readFileSync("components/onesystem/auth-session-control.tsx", "utf8");
const authGateSource = readFileSync("components/onesystem/live-supabase-auth-gate.tsx", "utf8");
const supabaseEnvSource = readFileSync("lib/supabase/env.ts", "utf8");
const profileBootstrapSource = readFileSync("lib/supabase/profile-bootstrap.ts", "utf8");
const shellSource = readFileSync("components/onesystem/app-shell.tsx", "utf8");

test("login page uses a real Supabase Auth form instead of placeholder inputs", () => {
  assert.match(loginPageSource, /LoginForm/);
  assert.match(loginFormSource, /signInWithPassword/);
  assert.match(loginFormSource, /getSession/);
  assert.match(loginFormSource, /onAuthStateChange/);
  assert.match(loginFormSource, /signOut/);
  assert.match(loginFormSource, /ensureBrowserProfile/);
  assert.match(loginFormSource, /data-testid="supabase-login-form"/);
  assert.match(loginFormSource, /placeholder:text-muted-foreground\/55/);
  assert.match(loginFormSource, /Continue to workspace/);
  assert.doesNotMatch(loginFormSource, /live Supabase|Supabase environment is missing|Checking Supabase credentials/);
  assert.doesNotMatch(loginPageSource, /Supabase Auth will back this screen once the client project is connected/);
});

test("ERP shell exposes session state and sign-out control", () => {
  assert.match(shellSource, /AuthSessionControl/);
  assert.match(shellSource, /LiveSupabaseAuthGate/);
  assert.match(authControlSource, /View profile/);
  assert.match(authControlSource, /Account menu for/);
  assert.match(authControlSource, /\.eq\("id", session\.user\.id\)/);
  assert.match(authControlSource, /signOut\(\{ scope: "local" \}\)/);
  assert.match(authControlSource, /href="\/login"/);
});

test("ERP shell redirects unsigned visitors to login and blocks editable workspaces", () => {
  assert.match(authGateSource, /data-testid="live-supabase-auth-gate"/);
  assert.match(authGateSource, /getSession/);
  assert.match(authGateSource, /onAuthStateChange/);
  assert.match(authGateSource, /useRouter/);
  assert.match(authGateSource, /router\.replace\("\/login"\)/);
  assert.match(authGateSource, /Opening sign-in/);
  assert.match(authGateSource, /Local-only ERP edits are disabled/);
  assert.match(shellSource, /<LiveSupabaseAuthGate>\{children\}<\/LiveSupabaseAuthGate>/);
});

test("Supabase client accepts the current publishable key name and legacy anon key name", () => {
  assert.match(supabaseEnvSource, /NEXT_PUBLIC_SUPABASE_URL/);
  assert.match(supabaseEnvSource, /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  assert.match(supabaseEnvSource, /NEXT_PUBLIC_SUPABASE_ANON_KEY/);
  assert.match(supabaseEnvSource, /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY \?\? process\.env\.NEXT_PUBLIC_SUPABASE_ANON_KEY/);
  assert.match(authGateSource, /public anon or publishable key/);
});

test("signed-in users bootstrap their own profile row for HR live data", () => {
  assert.match(profileBootstrapSource, /\.from\("profiles"\)/);
  assert.match(profileBootstrapSource, /\.eq\("id", session\.user\.id\)/);
  assert.match(profileBootstrapSource, /count === 0 \? "owner" : "staff"/);
  assert.match(profileBootstrapSource, /full_name: profileNameFromSession\(session\)/);
  assert.match(profileBootstrapSource, /active: true/);
});
