"use client";

import { RecordActions } from "@/components/ui/record-actions";

import Link from "next/link";
import { Textarea } from "@/components/ui/textarea";
import { invoiceMoney, loadInvoiceSummaries, summarizeInvoices, type InvoiceSummaryRow } from "@/lib/onesystem/invoices";
import { useEffect, useMemo, useState } from "react";
import { RiAddLine, RiDeleteBinLine, RiEditLine, RiSave3Line } from "@remixicon/react";

import { FormDialog } from "@/components/onesystem/form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import {
  type EditableErpRecord,
  getSupabaseSession,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import {
  clientToPeopleCrmPerson,
  loadLocalPeopleCrm,
  makePeopleCrmId,
  personDisplayName,
  saveLocalPeopleCrm,
  type PeopleCrmPerson
} from "@/lib/onesystem/people-crm";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";
import type { Client } from "@/lib/db/types";

type PeopleDraft = {
  id: string;
  remoteId?: string;
  name: string;
  phoneCountryCode: string;
  phone: string;
  email: string;
  company: string;
  source: string;
  billingAddress: string;
};

const CRM_ROUTE = "/crm";
const CRM_SOURCE_TABLES = ["clients", "enquiries", "catering_jobs", "quotations"];
const phoneCountryCodes = [
  { value: "+60", label: "Malaysia +60" },
  { value: "+65", label: "Singapore +65" }
];
const leadSourceOptions = [
  { value: "csv_import", label: "CSV import" },
  { value: "walk_in", label: "Walk-in" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "instagram", label: "Instagram" },
  { value: "referral", label: "Referral" },
  { value: "corporate", label: "Corporate" },
  { value: "other", label: "Other" }
];

const emptyDraft: PeopleDraft = {
  id: "",
  name: "",
  phoneCountryCode: "+60",
  phone: "",
  email: "",
  company: "",
  source: "whatsapp",
  billingAddress: ""
};

function NativeSelect({
  label,
  value,
  onChange,
  children
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <select
      aria-label={label}
      className="h-9 w-full rounded-4xl border border-input bg-input/30 px-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      onChange={(event) => onChange(event.target.value)}
      value={value}
    >
      {children}
    </select>
  );
}

function sourceLabel(source: string | null | undefined) {
  return leadSourceOptions.find((option) => option.value === source)?.label ?? source ?? "Other";
}

function splitPhoneForDraft(phone: string | null | undefined) {
  const normalized = (phone ?? "").trim();
  const country = phoneCountryCodes.find((option) => normalized.startsWith(option.value));

  if (!country) {
    return { phoneCountryCode: "+60", phone: normalized };
  }

  return {
    phoneCountryCode: country.value,
    phone: normalized.slice(country.value.length).trim()
  };
}

function phoneWithCountryCode(countryCode: string, phone: string) {
  const trimmed = phone.trim();

  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("+")) {
    return trimmed;
  }

  return `${countryCode} ${trimmed.replace(/^0+/, "")}`;
}

function recordStatusLabel(person: PeopleCrmPerson) {
  return person.remoteId ? "Client record" : "Local draft";
}

function personToDraft(person: PeopleCrmPerson): PeopleDraft {
  const phone = splitPhoneForDraft(person.phone);

  return {
    id: person.id,
    remoteId: person.remoteId,
    name: person.name,
    phoneCountryCode: phone.phoneCountryCode,
    phone: phone.phone,
    email: person.email ?? "",
    company: person.company ?? "",
    billingAddress: person.billing_address ?? "",
    source: person.source ?? "whatsapp"
  };
}

function draftToLocalPerson(draft: PeopleDraft): PeopleCrmPerson {
  return {
    id: draft.id || makePeopleCrmId(),
    remoteId: draft.remoteId,
    name: draft.name.trim(),
    phone: phoneWithCountryCode(draft.phoneCountryCode, draft.phone),
    email: draft.email.trim() || null,
    company: draft.company.trim() || null,
    source: draft.source.trim() || "whatsapp",
    billing_address: draft.billingAddress.trim() || null,
    created_at: new Date().toISOString()
  };
}

function crmSummaryRecord(rows: PeopleCrmPerson[]): EditableErpRecord {
  const latest = rows[0];

  return {
    id: "PEOPLE-CRM",
    title: latest?.name ?? "People CRM",
    subtitle: `${rows.length} people available for catering jobs`,
    status: rows.length ? "Active" : "Setup",
    owner: "Manager",
    nextAction: rows.length ? "Create catering job from CRM" : "Create first person",
    editableBy: "Manager / Staff",
    lockState: "Catering jobs reference CRM clients",
    updatedAt: new Date().toISOString(),
    source: "admin"
  };
}

async function syncCrmSummary(rows: PeopleCrmPerson[], action: string) {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { ok: false, status: "Live database not configured." };

  const record = crmSummaryRecord(rows);
  const result = await upsertSupabaseErpRecord(supabase, CRM_ROUTE, record, CRM_SOURCE_TABLES);

  if (result.ok) {
    await logSupabaseErpRecordAction(supabase, CRM_ROUTE, action, record, CRM_SOURCE_TABLES);
  }

  return result;
}

export function PeopleCrmConsole() {
  const [invoiceRows, setInvoiceRows] = useState<InvoiceSummaryRow[]>([]);
  const [invoiceError, setInvoiceError] = useState("");
  const [people, setPeople] = useState<PeopleCrmPerson[]>(() => loadLocalPeopleCrm());
  const [draft, setDraft] = useState<PeopleDraft>(emptyDraft);
  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "People CRM live sync ready" : "Local People CRM active");

  useEffect(() => {
    let active = true;
    const localRows = loadLocalPeopleCrm();
    setPeople(localRows);
    saveLocalErpRecords(CRM_ROUTE, [crmSummaryRecord(localRows)]);

    async function loadRemotePeople() {
      const supabase = createBrowserSupabaseClient();
      const session = supabase ? await getSupabaseSession(supabase) : null;

      if (!supabase || !session) return;

      const { data, error } = await supabase.from("clients").select("*").order("created_at", { ascending: false });

      if (!active) return;

      if (error) {
        setSyncStatus(`People CRM not loaded. Client records read failed: ${error.message}`);
        return;
      }

      const remoteRows = (data ?? []).map((client: Client) => clientToPeopleCrmPerson(client));
      setPeople(remoteRows);
      saveLocalPeopleCrm(remoteRows);
      saveLocalErpRecords(CRM_ROUTE, [crmSummaryRecord(remoteRows)]);
      setSyncStatus("People CRM loaded from client records");
      try {
        const invoices = await loadInvoiceSummaries(supabase);
        if (active) setInvoiceRows(invoices);
      } catch (failure) { if (active) setInvoiceError(failure instanceof Error ? failure.message : "Invoice totals could not be loaded."); }
    }

    void loadRemotePeople();

    return () => {
      active = false;
    };
  }, []);

  const filteredPeople = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return people;

    return people.filter((person) =>
      [person.name, person.company, person.phone, person.email, person.source]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [people, query]);

  const invoiceTotalsByCustomer = useMemo(() => new Map(people.map(person => [person.remoteId ?? person.id, summarizeInvoices(invoiceRows.filter(row => row.client_id === (person.remoteId ?? person.id)))])), [people, invoiceRows]);

  function persist(nextRows: PeopleCrmPerson[], status: string) {
    setPeople(nextRows);
    saveLocalPeopleCrm(nextRows);
    saveLocalErpRecords(CRM_ROUTE, [crmSummaryRecord(nextRows)]);
    setSyncStatus(status);
  }

  function openCreatePerson() {
    setDraft(emptyDraft);
    setFormOpen(true);
  }

  function editPerson(person: PeopleCrmPerson) {
    setDraft(personToDraft(person));
    setFormOpen(true);
  }

  function closePersonForm() {
    setDraft(emptyDraft);
    setFormOpen(false);
  }

  function updateDraft(field: keyof PeopleDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  async function savePerson() {
    const localPerson = draftToLocalPerson(draft);

    if (!localPerson.name) {
      setSyncStatus("People CRM record not saved. Name is required.");
      return;
    }

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session) {
      const nextRows = draft.id
        ? people.map((person) => (person.id === draft.id ? localPerson : person))
        : [localPerson, ...people];
      persist(nextRows, "People CRM record saved locally. Sign in to use it for Supabase catering jobs.");
      closePersonForm();
      return;
    }

    const payload = {
      name: localPerson.name,
      phone: localPerson.phone,
      email: localPerson.email,
      company: localPerson.company,
      source: localPerson.source,
      billing_address: localPerson.billing_address
    };

    const result = draft.remoteId
      ? await supabase.from("clients").update(payload).eq("id", draft.remoteId).select().single()
      : await supabase.from("clients").insert(payload).select().single();

    if (result.error || !result.data) {
      setSyncStatus(`People CRM record not saved. Client record write failed: ${result.error?.message ?? "No client row returned."}`);
      return;
    }

    const remotePerson = clientToPeopleCrmPerson(result.data as Client);
    const nextRows = draft.id
      ? people.map((person) => (person.id === draft.id ? remotePerson : person))
      : [remotePerson, ...people];
    const routeResult = await syncCrmSummary(nextRows, "people_crm_saved");
    const status = routeResult.ok ? "People CRM record saved to client records" : `People CRM record saved. Route summary pending: ${routeResult.status}`;
    persist(nextRows, status);
    closePersonForm();
  }

  async function deletePerson(person: PeopleCrmPerson) {
    if (!(await confirmDestructiveAction({ itemName: `CRM person ${personDisplayName(person)}` }))) return;

    const nextRows = people.filter((item) => item.id !== person.id);
    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (supabase && session && person.remoteId) {
      const { error } = await supabase.from("clients").delete().eq("id", person.remoteId);

      if (error) {
        setSyncStatus(`People CRM record not deleted. Client record delete failed: ${error.message}`);
        return;
      }

      const routeResult = await syncCrmSummary(nextRows, "people_crm_deleted");
      const status = routeResult.ok ? "People CRM record deleted from client records" : `People CRM record deleted. Route summary pending: ${routeResult.status}`;
      persist(nextRows, status);
      return;
    }

    persist(nextRows, "People CRM record removed locally.");
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="people-crm-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>People CRM</CardTitle>
            <CardDescription>Manage customer details, billing addresses and linked invoices.</CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        {invoiceError ? <p role="alert" className="text-sm text-red-700">Invoice totals unavailable: {invoiceError}</p> : null}
        <section className="mobile-metrics grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">People</p>
            <p className="text-3xl font-semibold">{people.length}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Companies</p>
            <p className="text-3xl font-semibold">{new Set(people.map((person) => person.company).filter(Boolean)).size}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Saved records</p>
            <p className="text-3xl font-semibold">{people.filter((person) => person.remoteId).length}</p>
          </div>
        </section>

        <FormDialog
          badge={draft.id ? "Edit CRM person" : "Create CRM person"}
          closeLabel="Close CRM form"
          description="Create a person here first, then select that person when creating a catering job."
          onClose={closePersonForm}
          open={formOpen}
          title={draft.id ? "Edit person" : "Create person"}
        >
          <section className="grid gap-3 rounded-2xl border bg-muted/20 p-4 md:grid-cols-2">
            <Input aria-label="CRM person name" onChange={(event) => updateDraft("name", event.target.value)} placeholder="Name" value={draft.name} />
            <Input aria-label="CRM company" onChange={(event) => updateDraft("company", event.target.value)} placeholder="Company" value={draft.company} />
            <div className="grid grid-cols-[minmax(8.5rem,0.42fr)_1fr] gap-2">
              <NativeSelect label="CRM phone country code" onChange={(value) => updateDraft("phoneCountryCode", value)} value={draft.phoneCountryCode}>
                {phoneCountryCodes.map((country) => (
                  <option key={country.value} value={country.value}>{country.label}</option>
                ))}
              </NativeSelect>
              <Input aria-label="CRM phone" onChange={(event) => updateDraft("phone", event.target.value)} placeholder="Phone" value={draft.phone} />
            </div>
            <Input aria-label="CRM email" onChange={(event) => updateDraft("email", event.target.value)} placeholder="Email" value={draft.email} />
            <NativeSelect label="Lead source" onChange={(value) => updateDraft("source", value)} value={draft.source}>
              {leadSourceOptions.map((source) => (
                <option key={source.value} value={source.value}>{source.label}</option>
              ))}
            </NativeSelect>
            <Textarea aria-label="CRM billing address" placeholder="Billing address" value={draft.billingAddress} onChange={event => updateDraft("billingAddress", event.target.value)} />
            <div className="flex gap-2">
              <Button className="gap-2" onClick={() => void savePerson()} type="button">
                {draft.id ? <RiSave3Line className="size-4" /> : <RiAddLine className="size-4" />}
                {draft.id ? "Save person" : "Create person"}
              </Button>
              <Button onClick={closePersonForm} type="button" variant="outline">Cancel</Button>
            </div>
          </section>
        </FormDialog>

        <div className="record-toolbar flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold">People listing</h3>
            <p className="text-sm text-muted-foreground">Catering jobs can only be created from one of these CRM records.</p>
          </div>
          <div className="record-controls flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="record-create-actions flex items-center justify-end gap-2">
              <Button className="gap-2" onClick={openCreatePerson} type="button">
              <RiAddLine className="size-4" />
              Create person
            </Button>
            </div>
            <div className="record-filters flex gap-2">
              <Input
              aria-label="Search people CRM"
              className="h-9 sm:w-72"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search people"
              value={query}
            />
            </div>
          </div>
        </div>



        <div className="record-list rounded-2xl border bg-background">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Invoices</TableHead>
                <TableHead>Outstanding</TableHead>
                <TableHead>Record</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredPeople.map((person) => (
                <TableRow key={person.id}>
                  <TableCell>
                    <span className="font-medium">{person.name}</span>
                    <p className="text-xs text-muted-foreground">{person.company || "No company"}</p>
                    {person.billing_address ? <p className="mt-1 max-w-xs whitespace-pre-line text-xs text-muted-foreground">{person.billing_address}</p> : null}
                  </TableCell>
                  <TableCell>
                    <span>{person.phone || "No phone"}</span>
                    <p className="text-xs text-muted-foreground">{person.email || "No email"}</p>
                  </TableCell>
                  <TableCell>{sourceLabel(person.source)}</TableCell>
                  <TableCell>{invoiceError ? "Unavailable" : invoiceTotalsByCustomer.get(person.remoteId ?? person.id)?.count ?? 0}</TableCell>
                  <TableCell>{invoiceError ? "Unavailable" : invoiceMoney(invoiceTotalsByCustomer.get(person.remoteId ?? person.id)?.outstanding ?? 0)}</TableCell>
                  <TableCell>{recordStatusLabel(person)}</TableCell>
                  <TableCell>
                    <RecordActions className="flex justify-end gap-2">
                      {person.remoteId ? <Button asChild size="sm" variant="outline"><Link href={`/finance/invoices?customer=${person.remoteId}`}>Invoices</Link></Button> : null}
                <Button onClick={() => editPerson(person)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                      <Button className="text-destructive" onClick={() => void deletePerson(person)} size="sm" type="button" variant="outline"><RiDeleteBinLine className="size-4" /></Button>
                    </RecordActions>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
