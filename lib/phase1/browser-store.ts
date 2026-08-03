import { normalizePhase1Records, seedPhase1Records, type Phase1Records } from "./finance-ledger";

export const phase1StorageKey = "atlas-maison-phase1-admin-records";

function canUseBrowserStorage() {
  return typeof window !== "undefined" && Boolean(window.localStorage);
}

export function loadPhase1Records(): Phase1Records {
  if (!canUseBrowserStorage()) {
    return seedPhase1Records();
  }

  const stored = window.localStorage.getItem(phase1StorageKey);
  if (!stored) {
    return seedPhase1Records();
  }

  try {
    return normalizePhase1Records(JSON.parse(stored));
  } catch {
    window.localStorage.removeItem(phase1StorageKey);
    return seedPhase1Records();
  }
}

export function savePhase1Records(records: unknown) {
  const normalized = normalizePhase1Records(records);

  if (canUseBrowserStorage()) {
    window.localStorage.setItem(phase1StorageKey, JSON.stringify(normalized));
  }

  return normalized;
}

export function resetPhase1Records() {
  const seeded = seedPhase1Records();

  if (canUseBrowserStorage()) {
    window.localStorage.removeItem(phase1StorageKey);
  }

  return seeded;
}
