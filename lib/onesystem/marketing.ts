import "server-only";

import { marketingPromotionSchema } from "@/lib/input/validation";
import { requestApproval } from "@/lib/onesystem/shared";
import { createServerSupabaseClient, type ServerSupabaseClient } from "@/lib/supabase/server";

const fallbackCampaigns = [
  { name: "Raya Gift Box", channel: "Instagram + WhatsApp", status: "Planning", owner: "Manager" },
  { name: "Eco Botanic Awareness", channel: "Outlet signage", status: "Active", owner: "Staff" },
  { name: "Catering Corporate Pack", channel: "Direct outreach", status: "Draft", owner: "Owner" }
];

export async function getMarketingDashboard(client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { source: "static" as const, campaigns: fallbackCampaigns, promotions: [], segments: [] };

  const [{ data: campaigns }, { data: promotions }, { data: segments }] = await Promise.all([
    supabase.from("campaigns").select("*").order("created_at", { ascending: false }),
    supabase.from("promotions").select("*").order("created_at", { ascending: false }),
    supabase.from("customer_segments").select("*").eq("active", true)
  ]);

  return {
    source: "supabase" as const,
    campaigns: campaigns ?? [],
    promotions: promotions ?? [],
    segments: segments ?? []
  };
}

export async function createCampaign(input: Record<string, unknown>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { ...input, status: "draft" };
  const { data, error } = await supabase.from("campaigns").insert({ ...input, status: "draft" }).select().single();
  if (error) throw error;
  return data;
}

export async function createPromotion(input: unknown, requestedBy?: string, client?: ServerSupabaseClient | null) {
  const parsed = marketingPromotionSchema.parse(input);
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { ...parsed, status: parsed.discountValue ? "pending" : "draft" };

  const status = parsed.discountValue ? "pending" : "draft";
  const { data, error } = await supabase.from("promotions").insert({
    campaign_id: parsed.campaignId,
    name: parsed.name,
    discount_type: parsed.discountType,
    discount_value: parsed.discountValue,
    starts_on: parsed.startsOn,
    ends_on: parsed.endsOn,
    status
  }).select().single();

  if (error) throw error;

  if (parsed.discountValue) {
    await requestApproval("promotions", String(data.id), requestedBy, supabase);
  }

  return data;
}

export async function assignCustomerSegment(input: Record<string, unknown>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return input;
  const { data, error } = await supabase.from("customer_segments").insert(input).select().single();
  if (error) throw error;
  return data;
}

export async function logCampaignActivity(input: Record<string, unknown>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return input;
  const { data, error } = await supabase.from("campaign_activities").insert(input).select().single();
  if (error) throw error;
  return data;
}
