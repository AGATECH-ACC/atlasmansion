import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);

function loadTsModule(filename, cache = new Map()) {
  const resolved = path.resolve(filename);
  if (cache.has(resolved)) {
    return cache.get(resolved).exports;
  }

  const source = fs.readFileSync(resolved, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true
    }
  }).outputText;
  const module = { exports: {} };
  cache.set(resolved, module);

  function localRequire(specifier) {
    if (specifier.startsWith(".")) {
      const nextPath = path.resolve(path.dirname(resolved), `${specifier}.ts`);
      return loadTsModule(nextPath, cache);
    }

    return require(specifier);
  }

  const context = vm.createContext({
    Blob,
    URL,
    exports: module.exports,
    globalThis,
    module,
    require: localRequire,
    window: globalThis.window
  });

  vm.runInContext(transpiled, context, { filename: resolved });
  return module.exports;
}

function installFakeWindow() {
  const storage = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key)
    }
  };
  return storage;
}

test("browser store loads normalized Phase 1 records from partial persisted state", () => {
  installFakeWindow();
  const { loadPhase1Records, phase1StorageKey, savePhase1Records } = loadTsModule("lib/phase1/browser-store.ts");
  savePhase1Records({
    feedmeSales: [
      {
        id: "stored-feedme",
        date: "2026-06-15",
        outlet: "Atlantis",
        cash: "100",
        card: "200",
        tng: "0",
        duitnow: "0",
        other: "0",
        totalSales: "300",
        transactions: "12",
        averageSpend: "25",
        topProducts: "Croissant | Latte"
      }
    ]
  });

  const loaded = loadPhase1Records();

  assert.equal(phase1StorageKey, "atlas-maison-phase1-admin-records");
  assert.equal(loaded.feedmeSales[0].totalSales, 300);
  assert.deepEqual(Array.from(loaded.feedmeSales[0].topProducts), ["Croissant", "Latte"]);
  assert.ok(loaded.expenses.length > 0);
});

test("browser store reset clears saved records and returns seed data", () => {
  installFakeWindow();
  const { loadPhase1Records, resetPhase1Records, savePhase1Records } = loadTsModule("lib/phase1/browser-store.ts");
  savePhase1Records({ expenses: [] });

  assert.equal(loadPhase1Records().expenses.length, 0);

  const reset = resetPhase1Records();

  assert.equal(reset.expenses.length, 5);
  assert.equal(loadPhase1Records().expenses.length, 5);
});
