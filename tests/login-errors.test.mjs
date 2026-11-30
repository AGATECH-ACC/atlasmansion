import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

// Exercise the actual submit handler and rendered alert with a mocked auth service.
function loginHarness(signIn) {
  const state = [];
  const effects = [];
  const timers = new Map();
  const navigations = [];
  let cursor = 0;
  let mounted = false;
  let timerId = 0;
  const client = { auth: {
    getSession: async () => ({ data: { session: null }, error: null }),
    onAuthStateChange: () => ({ data: { listener: null, subscription: { unsubscribe() {} } } }),
    signInWithPassword: signIn
  } };
  const jsx = (type, props) => ({ type, props });
  const module = { exports: {} };
  const context = vm.createContext({
    module, exports: module.exports, Error, Promise,
    setTimeout: (fn) => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: (id) => timers.delete(id),
    require(name) {
      if (name === "react") return {
        useState(initial) {
          const index = cursor++;
          if (!(index in state)) state[index] = initial;
          return [state[index], value => { state[index] = value; }];
        },
        useEffect(fn) { if (!mounted) effects.push(fn); }
      };
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "next/navigation") return { useRouter: () => ({ push: path => navigations.push(path), refresh() {} }) };
      if (name === "@/lib/supabase/browser") return { createBrowserSupabaseClient: () => client, hasBrowserSupabaseEnv: () => true };
      if (name === "@/lib/supabase/profile-bootstrap") return { ensureBrowserProfile: async () => {} };
      if (name === "@/data/onesystem") return { activeClient: {} };
      return new Proxy({}, { get: (_, key) => key });
    }
  });
  const source = readFileSync("components/onesystem/login-form.tsx", "utf8");
  vm.runInContext(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020
  } }).outputText, context);
  function render() { cursor = 0; return module.exports.LoginForm(); }
  function find(node, predicate) {
    if (!node || typeof node !== "object" || node.type === "noscript") return null;
    if (predicate(node)) return node;
    const children = [node.props?.children].flat(Infinity);
    for (const child of children) { const found = find(child, predicate); if (found) return found; }
    return null;
  }
  return {
    render, find, timers, navigations,
    async mount() { render(); mounted = true; effects.forEach(fn => fn()); await new Promise(resolve => setImmediate(resolve)); },
    submit() { return find(render(), node => node.type === "form").props.onSubmit({ preventDefault() {} }); },
    alert() { return JSON.stringify(find(render(), node => node.props?.role === "alert")); },
    busy() { return find(render(), node => node.props?.type === "submit").props.disabled; }
  };
}

test("form cannot submit before hydration", () => {
  const harness = loginHarness(() => assert.fail("must not call auth"));
  assert.equal(harness.busy(), true);
});

for (const [name, signIn, expected] of [
  ["rejected credentials", async () => ({ data: { session: null }, error: new Error("Invalid login credentials") }), "Incorrect email or password"],
  ["network exception", async () => { throw new TypeError("Failed to fetch"); }, "Cannot reach the sign-in service"],
  ["missing session", async () => ({ data: { session: null }, error: null }), "Sign-in did not complete"],
  ["unconfirmed email", async () => ({ data: { session: null }, error: new Error("Email not confirmed") }), "Email not confirmed"]
]) {
  test(`${name} displays an alert and allows retry`, async () => {
    const harness = loginHarness(signIn);
    await harness.mount();
    await harness.submit();
    assert.ok(harness.alert().includes(expected));
    assert.equal(harness.busy(), false);
    assert.deepEqual(harness.navigations, []);
    assert.equal(harness.timers.size, 0);
  });
}

test("stalled sign-in times out visibly and allows retry", async () => {
  const harness = loginHarness(() => new Promise(() => {}));
  await harness.mount();
  const pending = harness.submit();
  assert.equal(harness.busy(), true);
  for (const callback of harness.timers.values()) callback();
  await pending;
  assert.ok(harness.alert().includes("Sign-in is taking too long"));
  assert.equal(harness.busy(), false);
});

test("successful sign-in opens the workspace without an error", async () => {
  const harness = loginHarness(async () => ({ data: { session: { user: { email: "test@example.com" } } }, error: null }));
  await harness.mount();
  await harness.submit();
  assert.equal(harness.alert(), "null");
  assert.deepEqual(harness.navigations, ["/company-dashboard"]);
});
