import { cateringJobs } from "@/data/onesystem";
import type { Client } from "@/lib/db/types";

export type PeopleCrmPerson = Pick<Client, "id" | "name" | "phone" | "email" | "company" | "source" | "created_at"> & {
  remoteId?: string;
  billing_address?: string | null;
};

export const PEOPLE_CRM_STORAGE_KEY = "atlas-maison-people-crm";

export function makePeopleCrmId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `people-local-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `people-local-${Date.now().toString(36)}`;
}

export function isRemotePeopleCrmId(value: string | null | undefined) {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value));
}

export function personDisplayName(person: Pick<PeopleCrmPerson, "name" | "company">) {
  return person.company && person.company !== person.name ? `${person.name} - ${person.company}` : person.name;
}

export function clientToPeopleCrmPerson(client: Client): PeopleCrmPerson {
  return {
    id: String(client.id),
    remoteId: String(client.id),
    name: client.name,
    phone: client.phone,
    email: client.email,
    company: client.company,
    billing_address: client.billing_address,
    source: client.source,
    created_at: client.created_at
  };
}

export function seedPeopleCrm(): PeopleCrmPerson[] {
  const seen = new Set<string>();

  return cateringJobs.flatMap((job, index) => {
    const key = job.client.trim().toLowerCase();

    if (!key || seen.has(key)) {
      return [];
    }

    seen.add(key);

    return [{
      id: `crm-seed-${index + 1}`,
      name: job.client,
      phone: null,
      email: null,
      company: job.client,
      source: "seed_catering",
      created_at: "2026-06-14T00:00:00.000Z"
    }];
  });
}

export function loadLocalPeopleCrm() {
  if (typeof window === "undefined") {
    return seedPeopleCrm();
  }

  const raw = window.localStorage.getItem(PEOPLE_CRM_STORAGE_KEY);

  if (!raw) {
    return seedPeopleCrm();
  }

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as PeopleCrmPerson[] : seedPeopleCrm();
  } catch {
    return seedPeopleCrm();
  }
}

export function saveLocalPeopleCrm(rows: PeopleCrmPerson[]) {
  window.localStorage.setItem(PEOPLE_CRM_STORAGE_KEY, JSON.stringify(rows));
}
