"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine,
  RiCheckboxCircleLine,
  RiDeleteBinLine,
  RiEditLine,
  RiPauseCircleLine,
  RiSave3Line
} from "@remixicon/react";

import { MetricCard } from "@/components/onesystem/app-shell";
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
import { Textarea } from "@/components/ui/textarea";
import {
  deleteSupabaseErpRecord,
  type EditableErpRecord,
  getSupabaseSession,
  loadLocalErpRecords,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";
import type { ApprovalStatus } from "@/lib/db/types";

type ChannelStatus = "planned" | "active" | "paused" | "completed";

type MarketingCampaignRecord = {
  id: string;
  remoteCampaignId?: string;
  campaignRef: string;
  name: string;
  segment: string;
  channel: string;
  handleOrLocation: string;
  objective: string;
  offerName: string;
  discountType: string;
  discountValue: number;
  budget: number;
  expectedRevenue: number;
  startsOn: string;
  endsOn: string;
  approvalStatus: ApprovalStatus;
  channelStatus: ChannelStatus;
  activityType: string;
  metricName: string;
  metricValue: number;
  nextAction: string;
  notes: string;
  updatedAt: string;
};

type MarketingDraft = Omit<
  MarketingCampaignRecord,
  "discountValue" | "budget" | "expectedRevenue" | "metricValue" | "updatedAt"
> & {
  discountValue: string;
  budget: string;
  expectedRevenue: string;
  metricValue: string;
};

const MARKETING_ROUTE = "/marketing";
const MARKETING_STORAGE_KEY = "atlas-maison-marketing-control-records";
const MARKETING_SOURCE_TABLES = ["campaigns", "campaign_channels", "promotions", "customer_segments", "campaign_activities"];
const approvalOptions: ApprovalStatus[] = ["draft", "pending", "approved", "rejected", "voided"];
const channelStatusOptions: ChannelStatus[] = ["planned", "active", "paused", "completed"];
const channelOptions = ["Instagram", "WhatsApp", "Outlet signage", "Direct outreach", "Marketplace", "Email"];
const segmentOptions = ["Retail gifting", "Corporate catering", "Eco Botanic regulars", "Private events", "Wholesale leads"];

const seedCampaigns: MarketingCampaignRecord[] = [
  {
    id: "marketing-raya-gift-box",
    campaignRef: "CAM-RAYA",
    name: "Raya Gift Box",
    segment: "Retail gifting",
    channel: "Instagram",
    handleOrLocation: "@atlasmaison",
    objective: "Pre-sell seasonal gift boxes",
    offerName: "Gift box early bird",
    discountType: "percentage",
    discountValue: 8,
    budget: 600,
    expectedRevenue: 6200,
    startsOn: "2026-06-14",
    endsOn: "2026-07-05",
    approvalStatus: "pending",
    channelStatus: "planned",
    activityType: "content",
    metricName: "leads",
    metricValue: 18,
    nextAction: "Approve promotion",
    notes: "Instagram and WhatsApp launch assets ready for owner approval.",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "marketing-eco-awareness",
    campaignRef: "CAM-ECO",
    name: "Eco Botanic Awareness",
    segment: "Eco Botanic regulars",
    channel: "Outlet signage",
    handleOrLocation: "Eco Botanic Kiosk",
    objective: "Increase kiosk repeat traffic",
    offerName: "Morning pastry bundle",
    discountType: "fixed",
    discountValue: 3,
    budget: 240,
    expectedRevenue: 2800,
    startsOn: "2026-06-10",
    endsOn: "2026-06-30",
    approvalStatus: "approved",
    channelStatus: "active",
    activityType: "signage",
    metricName: "redemptions",
    metricValue: 42,
    nextAction: "Log activity",
    notes: "Outlet counter signage is live.",
    updatedAt: "2026-06-14T00:00:00.000Z"
  },
  {
    id: "marketing-corporate-pack",
    campaignRef: "CAM-CORP",
    name: "Catering Corporate Pack",
    segment: "Corporate catering",
    channel: "Direct outreach",
    handleOrLocation: "Owner contact list",
    objective: "Generate June catering enquiries",
    offerName: "Meeting box bundle",
    discountType: "none",
    discountValue: 0,
    budget: 320,
    expectedRevenue: 8500,
    startsOn: "2026-06-15",
    endsOn: "2026-07-15",
    approvalStatus: "draft",
    channelStatus: "planned",
    activityType: "outreach",
    metricName: "replies",
    metricValue: 0,
    nextAction: "Prepare contact list",
    notes: "Draft offer for corporate breakfast and tea boxes.",
    updatedAt: "2026-06-14T00:00:00.000Z"
  }
];

const emptyDraft: MarketingDraft = {
  id: "",
  campaignRef: "",
  name: "",
  segment: "Retail gifting",
  channel: "Instagram",
  handleOrLocation: "",
  objective: "",
  offerName: "",
  discountType: "percentage",
  discountValue: "0",
  budget: "0",
  expectedRevenue: "0",
  startsOn: "2026-06-14",
  endsOn: "2026-06-30",
  approvalStatus: "draft",
  channelStatus: "planned",
  activityType: "content",
  metricName: "leads",
  metricValue: "0",
  nextAction: "Review campaign",
  notes: ""
};

function makeCampaignId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `marketing-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `marketing-${Date.now().toString(36)}`;
}

function makeCampaignRef(name: string) {
  const body = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 16) || "CAMPAIGN";

  return `CAM-${body}`;
}

function numberValue(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function money(value: number) {
  return new Intl.NumberFormat("en-MY", {
    currency: "MYR",
    maximumFractionDigits: 0,
    style: "currency"
  }).format(value);
}

function loadLocalMarketingRows() {
  if (typeof window === "undefined") return seedCampaigns;

  const raw = window.localStorage.getItem(MARKETING_STORAGE_KEY);
  if (!raw) return seedCampaigns;

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as MarketingCampaignRecord[] : seedCampaigns;
  } catch {
    return seedCampaigns;
  }
}

function saveLocalMarketingRows(rows: MarketingCampaignRecord[]) {
  window.localStorage.setItem(MARKETING_STORAGE_KEY, JSON.stringify(rows));
}

function campaignToDraft(record: MarketingCampaignRecord): MarketingDraft {
  return {
    ...record,
    budget: String(record.budget),
    discountValue: String(record.discountValue),
    expectedRevenue: String(record.expectedRevenue),
    metricValue: String(record.metricValue)
  };
}

function draftToCampaign(draft: MarketingDraft): MarketingCampaignRecord {
  const name = draft.name.trim() || "Untitled campaign";

  return {
    ...draft,
    id: draft.id || makeCampaignId(),
    campaignRef: draft.campaignRef.trim() || makeCampaignRef(name),
    name,
    segment: draft.segment.trim() || "Retail gifting",
    channel: draft.channel.trim() || "Instagram",
    handleOrLocation: draft.handleOrLocation.trim(),
    objective: draft.objective.trim() || "Demand generation",
    offerName: draft.offerName.trim() || "No promotion",
    discountType: draft.discountType.trim() || "none",
    discountValue: numberValue(draft.discountValue),
    budget: numberValue(draft.budget),
    expectedRevenue: numberValue(draft.expectedRevenue),
    activityType: draft.activityType.trim() || "activity",
    metricName: draft.metricName.trim() || "leads",
    metricValue: numberValue(draft.metricValue),
    nextAction: draft.nextAction.trim() || "Review campaign",
    notes: draft.notes.trim(),
    updatedAt: new Date().toISOString()
  };
}

function statusClass(status: ApprovalStatus, channelStatus: ChannelStatus) {
  if (status === "approved" && channelStatus === "active") return "bg-emerald-50 text-emerald-700";
  if (channelStatus === "paused" || status === "pending") return "bg-amber-50 text-amber-800";
  if (status === "voided" || status === "rejected") return "bg-red-50 text-red-700";
  if (channelStatus === "completed") return "bg-blue-50 text-blue-700";
  return "bg-muted text-muted-foreground";
}

function marketingErpRecords(rows: MarketingCampaignRecord[]): EditableErpRecord[] {
  return [...rows]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((row) => ({
      id: row.campaignRef,
      title: row.name,
      subtitle: `${row.segment} - ${row.channel} - ${row.offerName}`,
      status: row.approvalStatus === "approved" ? row.channelStatus : row.approvalStatus,
      owner: row.approvalStatus === "pending" ? "Owner" : "Manager",
      nextAction: row.nextAction,
      editableBy: row.approvalStatus === "approved" ? "Manager" : "Owner / Manager",
      lockState: row.approvalStatus === "approved" ? "Promotion approved; use activity log" : "Draft editable",
      amount: money(row.expectedRevenue),
      updatedAt: row.updatedAt,
      source: "admin"
    }));
}

function publishMarketingRows(rows: MarketingCampaignRecord[]) {
  const records = marketingErpRecords(rows);
  const existing = loadLocalErpRecords(MARKETING_ROUTE, []);
  const campaignIds = new Set(records.map((record) => record.id));
  saveLocalErpRecords(MARKETING_ROUTE, [
    ...records,
    ...existing.filter((record) => !campaignIds.has(record.id))
  ]);
  return records[0];
}

function removePublishedMarketingRecord(recordId: string) {
  const existing = loadLocalErpRecords(MARKETING_ROUTE, []);
  saveLocalErpRecords(MARKETING_ROUTE, existing.filter((record) => record.id !== recordId));
}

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

export function MarketingControlConsole() {
  const [rows, setRows] = useState<MarketingCampaignRecord[]>(seedCampaigns);
  const [draft, setDraft] = useState<MarketingDraft>(emptyDraft);
  const [formOpen, setFormOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase marketing sync ready" : "Local marketing control active");

  useEffect(() => {
    const localRows = loadLocalMarketingRows();
    setRows(localRows);
    publishMarketingRows(localRows);
  }, []);

  const totals = useMemo(() => ({
    campaigns: rows.length,
    active: rows.filter((row) => row.channelStatus === "active").length,
    pending: rows.filter((row) => row.approvalStatus === "pending" || row.approvalStatus === "draft").length,
    approvedOffers: rows.filter((row) => row.approvalStatus === "approved").length,
    budget: rows.reduce((sum, row) => sum + row.budget, 0),
    expectedRevenue: rows.reduce((sum, row) => sum + row.expectedRevenue, 0)
  }), [rows]);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;

    return rows.filter((row) =>
      [row.campaignRef, row.name, row.segment, row.channel, row.offerName, row.objective, row.approvalStatus, row.channelStatus, row.nextAction]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [query, rows]);

  function persist(nextRows: MarketingCampaignRecord[], status: string) {
    setRows(nextRows);
    saveLocalMarketingRows(nextRows);
    publishMarketingRows(nextRows);
    setSyncStatus(status);
  }

  async function syncCampaign(record: MarketingCampaignRecord, nextRows: MarketingCampaignRecord[]) {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setSyncStatus("Marketing campaign saved locally. Add Supabase env to sync.");
      return;
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setSyncStatus("Marketing campaign saved locally. Sign in for Supabase sync.");
      return;
    }

    const { data: segment, error: segmentError } = await supabase
      .from("customer_segments")
      .upsert({
        name: record.segment,
        description: `${record.segment} segment for marketing campaigns`,
        active: true
      }, { onConflict: "name" })
      .select()
      .single();

    if (segmentError || !segment) {
      setSyncStatus("Marketing saved locally. Customer segment sync pending.");
      return;
    }

    const { data: campaign, error: campaignError } = await supabase
      .from("campaigns")
      .upsert({
        ...(record.remoteCampaignId ? { id: record.remoteCampaignId } : {}),
        campaign_ref: record.campaignRef,
        name: record.name,
        objective: record.objective,
        status: record.approvalStatus,
        starts_on: record.startsOn,
        ends_on: record.endsOn,
        owner_id: session.user.id,
        customer_segment_id: segment.id,
        source_system: "atlas_marketing_console",
        source_row_id: record.id
      }, { onConflict: "campaign_ref" })
      .select()
      .single();

    if (campaignError || !campaign) {
      setSyncStatus("Marketing saved locally. Campaign table sync pending.");
      return;
    }

    const { data: existingChannel } = await supabase
      .from("campaign_channels")
      .select("id")
      .eq("campaign_id", campaign.id)
      .eq("channel", record.channel)
      .limit(1)
      .maybeSingle();

    if (existingChannel?.id) {
      await supabase
        .from("campaign_channels")
        .update({
          handle_or_location: record.handleOrLocation || null,
          status: record.channelStatus
        })
        .eq("id", existingChannel.id);
    } else {
      await supabase.from("campaign_channels").insert({
        campaign_id: campaign.id,
        channel: record.channel,
        handle_or_location: record.handleOrLocation || null,
        status: record.channelStatus
      });
    }

    const { data: existingPromotion } = await supabase
      .from("promotions")
      .select("id")
      .eq("campaign_id", campaign.id)
      .eq("name", record.offerName)
      .limit(1)
      .maybeSingle();

    const promotionPayload = {
      campaign_id: campaign.id,
      name: record.offerName,
      discount_type: record.discountType,
      discount_value: record.discountValue,
      starts_on: record.startsOn,
      ends_on: record.endsOn,
      status: record.approvalStatus,
      approved_by: record.approvalStatus === "approved" ? session.user.id : null,
      approved_at: record.approvalStatus === "approved" ? new Date().toISOString() : null
    };

    if (existingPromotion?.id) {
      await supabase.from("promotions").update(promotionPayload).eq("id", existingPromotion.id);
    } else {
      await supabase.from("promotions").insert(promotionPayload);
    }

    await supabase.from("campaign_activities").insert({
      campaign_id: campaign.id,
      activity_date: new Date().toISOString().slice(0, 10),
      activity_type: record.activityType,
      channel: record.channel,
      notes: record.notes || record.nextAction,
      metric_name: record.metricName,
      metric_value: record.metricValue,
      created_by: session.user.id
    });

    const synced = { ...record, remoteCampaignId: campaign.id };
    const syncedRows = nextRows.map((row) => (row.id === synced.id ? synced : row));
    const commandRecord = publishMarketingRows(syncedRows);

    setRows(syncedRows);
    saveLocalMarketingRows(syncedRows);

    if (commandRecord) {
      const erpResult = await upsertSupabaseErpRecord(supabase, MARKETING_ROUTE, commandRecord, MARKETING_SOURCE_TABLES);

      if (erpResult.ok) {
        await logSupabaseErpRecordAction(supabase, MARKETING_ROUTE, "marketing_campaign_saved", commandRecord, MARKETING_SOURCE_TABLES);
      }
    }

    setSyncStatus("Marketing campaign saved to Supabase");
  }

  function saveCampaign() {
    const record = draftToCampaign(draft);
    const nextRows = rows.some((row) => row.id === record.id)
      ? rows.map((row) => (row.id === record.id ? record : row))
      : [record, ...rows];

    persist(nextRows, "Marketing campaign saved locally.");
    void syncCampaign(record, nextRows);
    setDraft(emptyDraft);
    setFormOpen(false);
  }

  function editCampaign(record: MarketingCampaignRecord) {
    setDraft(campaignToDraft(record));
    setFormOpen(true);
  }

  function openCreateCampaign() {
    setDraft(emptyDraft);
    setFormOpen(true);
  }

  function closeCampaignForm() {
    setFormOpen(false);
    setDraft(emptyDraft);
  }

  function updateCampaign(record: MarketingCampaignRecord, patch: Partial<MarketingCampaignRecord>, status: string) {
    const nextRecord = { ...record, ...patch, updatedAt: new Date().toISOString() };
    const nextRows = rows.map((row) => (row.id === record.id ? nextRecord : row));

    persist(nextRows, status);
    void syncCampaign(nextRecord, nextRows);
  }

  function approveCampaign(record: MarketingCampaignRecord) {
    updateCampaign(record, {
      approvalStatus: "approved",
      channelStatus: "active",
      nextAction: "Track campaign activity"
    }, "Campaign approved locally.");
  }

  function pauseCampaign(record: MarketingCampaignRecord) {
    updateCampaign(record, {
      channelStatus: "paused",
      nextAction: "Review paused campaign"
    }, "Campaign paused locally.");
  }

  function completeCampaign(record: MarketingCampaignRecord) {
    updateCampaign(record, {
      channelStatus: "completed",
      nextAction: "Review results"
    }, "Campaign completed locally.");
  }

  async function syncDeleteCampaign(record: MarketingCampaignRecord) {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setSyncStatus("Marketing campaign deleted locally. Add Supabase env to sync delete.");
      return;
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setSyncStatus("Marketing campaign deleted locally. Sign in for Supabase delete.");
      return;
    }

    const campaignDelete = record.remoteCampaignId
      ? await supabase.from("campaigns").delete().eq("id", record.remoteCampaignId)
      : await supabase.from("campaigns").delete().eq("campaign_ref", record.campaignRef);

    if (campaignDelete.error) {
      setSyncStatus(`Marketing campaign deleted locally. Supabase campaign delete pending: ${campaignDelete.error.message}`);
      return;
    }

    const erpResult = await deleteSupabaseErpRecord(supabase, record.campaignRef);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, MARKETING_ROUTE, "marketing_campaign_deleted", marketingErpRecords([record])[0], MARKETING_SOURCE_TABLES);
    }

    setSyncStatus(erpResult.ok ? "Marketing campaign deleted from Supabase" : erpResult.status);
  }

  async function deleteCampaign(record: MarketingCampaignRecord) {
    if (!(await confirmDestructiveAction({ itemName: `marketing campaign ${record.name}` }))) return;

    const nextRows = rows.filter((row) => row.id !== record.id);
    persist(nextRows, "Marketing campaign deleted locally.");
    removePublishedMarketingRecord(record.campaignRef);
    void syncDeleteCampaign(record);
  }

  function updateDraft(field: keyof MarketingDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="marketing-control-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>Marketing Campaign Control</CardTitle>
            <CardDescription>
              Create campaigns, assign channels and segments, approve promotions, log activity and keep demand work visible in Command Center.
            </CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <MetricCard detail="Campaign records" label="Campaigns" value={`${totals.campaigns}`} />
          <MetricCard detail="Currently active channels" label="Active" tone="good" value={`${totals.active}`} />
          <MetricCard detail="Draft or approval queue" label="Needs Approval" tone="warn" value={`${totals.pending}`} />
          <MetricCard detail={`${money(totals.budget)} budget`} label="Expected Revenue" value={money(totals.expectedRevenue)} />
        </section>

        <FormDialog
          badge={draft.id ? "Edit campaign" : "Create campaign"}
          closeLabel="Close campaign form"
          description="Create campaigns, assign channels and segments, approve promotions and log activity."
          onClose={closeCampaignForm}
          open={formOpen}
          title={draft.id ? "Edit Campaign" : "Create Campaign"}
        >
          <section className="grid gap-3 rounded-2xl border bg-background p-4 md:grid-cols-2 xl:grid-cols-6">
            <Input aria-label="Campaign reference" onChange={(event) => updateDraft("campaignRef", event.target.value)} placeholder="Campaign ref" value={draft.campaignRef} />
            <Input aria-label="Campaign name" onChange={(event) => updateDraft("name", event.target.value)} placeholder="Campaign name" value={draft.name} />
            <NativeSelect label="Customer segment" onChange={(value) => updateDraft("segment", value)} value={draft.segment}>
              {segmentOptions.map((segment) => <option key={segment} value={segment}>{segment}</option>)}
            </NativeSelect>
            <NativeSelect label="Marketing channel" onChange={(value) => updateDraft("channel", value)} value={draft.channel}>
              {channelOptions.map((channel) => <option key={channel} value={channel}>{channel}</option>)}
            </NativeSelect>
            <Input aria-label="Handle or location" onChange={(event) => updateDraft("handleOrLocation", event.target.value)} placeholder="Handle or location" value={draft.handleOrLocation} />
            <NativeSelect label="Approval status" onChange={(value) => updateDraft("approvalStatus", value)} value={draft.approvalStatus}>
              {approvalOptions.map((status) => <option key={status} value={status}>{status}</option>)}
            </NativeSelect>
            <Input aria-label="Promotion name" onChange={(event) => updateDraft("offerName", event.target.value)} placeholder="Promotion name" value={draft.offerName} />
            <NativeSelect label="Discount type" onChange={(value) => updateDraft("discountType", value)} value={draft.discountType}>
              <option value="none">none</option>
              <option value="percentage">percentage</option>
              <option value="fixed">fixed</option>
              <option value="bundle">bundle</option>
            </NativeSelect>
            <Input aria-label="Discount value" inputMode="decimal" onChange={(event) => updateDraft("discountValue", event.target.value)} placeholder="Discount" value={draft.discountValue} />
            <Input aria-label="Campaign budget" inputMode="decimal" onChange={(event) => updateDraft("budget", event.target.value)} placeholder="Budget" value={draft.budget} />
            <Input aria-label="Expected revenue" inputMode="decimal" onChange={(event) => updateDraft("expectedRevenue", event.target.value)} placeholder="Expected revenue" value={draft.expectedRevenue} />
            <NativeSelect label="Channel status" onChange={(value) => updateDraft("channelStatus", value)} value={draft.channelStatus}>
              {channelStatusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
            </NativeSelect>
            <Input aria-label="Starts on" onChange={(event) => updateDraft("startsOn", event.target.value)} placeholder="Starts on" value={draft.startsOn} />
            <Input aria-label="Ends on" onChange={(event) => updateDraft("endsOn", event.target.value)} placeholder="Ends on" value={draft.endsOn} />
            <Input aria-label="Activity type" onChange={(event) => updateDraft("activityType", event.target.value)} placeholder="Activity type" value={draft.activityType} />
            <Input aria-label="Metric name" onChange={(event) => updateDraft("metricName", event.target.value)} placeholder="Metric name" value={draft.metricName} />
            <Input aria-label="Metric value" inputMode="decimal" onChange={(event) => updateDraft("metricValue", event.target.value)} placeholder="Metric value" value={draft.metricValue} />
            <Input aria-label="Next marketing action" onChange={(event) => updateDraft("nextAction", event.target.value)} placeholder="Next action" value={draft.nextAction} />
            <Textarea
              aria-label="Campaign objective"
              className="min-h-14 xl:col-span-3"
              onChange={(event) => updateDraft("objective", event.target.value)}
              placeholder="Campaign objective"
              value={draft.objective}
            />
            <Textarea
              aria-label="Campaign notes"
              className="min-h-14 xl:col-span-3"
              onChange={(event) => updateDraft("notes", event.target.value)}
              placeholder="Activity notes, approval context, creative requirement"
              value={draft.notes}
            />
            <div className="flex flex-wrap gap-2 xl:col-span-6">
              <Button className="gap-2" onClick={saveCampaign} type="button">
                {draft.id ? <RiSave3Line className="size-4" /> : <RiAddLine className="size-4" />}
                {draft.id ? "Save campaign" : "Create campaign"}
              </Button>
              <Button onClick={closeCampaignForm} type="button" variant="outline">Cancel</Button>
            </div>
          </section>
        </FormDialog>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold">Campaign list</h3>
            <p className="text-sm text-muted-foreground">Each campaign can be edited, approved, paused, completed or deleted from this GUI.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button className="gap-2" onClick={openCreateCampaign} type="button">
              <RiAddLine className="size-4" />
              Create campaign
            </Button>
            <Input
              aria-label="Search marketing"
              className="h-9 sm:w-72"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search campaigns"
              value={query}
            />
          </div>
        </div>

        <div className="grid gap-3 md:hidden">
          {filteredRows.map((record) => (
            <div className="rounded-2xl border bg-background p-4" key={`mobile-${record.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{record.name}</div>
                  <p className="text-xs text-muted-foreground">{record.campaignRef} - {record.segment}</p>
                </div>
                <Badge className={statusClass(record.approvalStatus, record.channelStatus)} variant="secondary">
                  {record.channelStatus}
                </Badge>
              </div>
              <div className="mt-3 grid gap-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Channel</span><span>{record.channel}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Offer</span><span>{record.offerName}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Expected</span><span>{money(record.expectedRevenue)}</span></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => editCampaign(record)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                <Button onClick={() => approveCampaign(record)} size="sm" type="button" variant="outline"><RiCheckboxCircleLine className="size-4" /> Approve</Button>
                <Button onClick={() => pauseCampaign(record)} size="sm" type="button" variant="outline"><RiPauseCircleLine className="size-4" /> Pause</Button>
                <Button onClick={() => completeCampaign(record)} size="sm" type="button" variant="outline">Complete</Button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden rounded-2xl border bg-background md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campaign</TableHead>
                <TableHead>Segment</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Promotion</TableHead>
                <TableHead className="text-right">Expected</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((record) => (
                <TableRow key={record.id}>
                  <TableCell className="whitespace-normal">
                    <div className="font-medium">{record.name}</div>
                    <p className="text-xs text-muted-foreground">{record.campaignRef} - {record.objective}</p>
                  </TableCell>
                  <TableCell className="whitespace-normal">{record.segment}</TableCell>
                  <TableCell className="whitespace-normal">
                    <div>{record.channel}</div>
                    <p className="text-xs text-muted-foreground">{record.handleOrLocation || "No handle"}</p>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <div>{record.offerName}</div>
                    <p className="text-xs text-muted-foreground">{record.discountType} {record.discountValue}</p>
                  </TableCell>
                  <TableCell className="text-right">{money(record.expectedRevenue)}</TableCell>
                  <TableCell>
                    <Badge className={statusClass(record.approvalStatus, record.channelStatus)} variant="secondary">
                      {record.approvalStatus} / {record.channelStatus}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button onClick={() => editCampaign(record)} size="sm" type="button" variant="outline"><RiEditLine className="size-4" /> Edit</Button>
                      <Button onClick={() => approveCampaign(record)} size="sm" type="button" variant="outline">Approve</Button>
                      <Button onClick={() => pauseCampaign(record)} size="sm" type="button" variant="outline">Pause</Button>
                      <Button onClick={() => completeCampaign(record)} size="sm" type="button" variant="outline">Complete</Button>
                      <Button className="text-destructive" onClick={() => void deleteCampaign(record)} size="sm" type="button" variant="outline"><RiDeleteBinLine className="size-4" /></Button>
                    </div>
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
