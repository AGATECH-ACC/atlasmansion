import "server-only";

import { inventoryItems, productionPlans } from "@/data/onesystem";
import type { BatchItem, InventoryMovement, ProductionBatch, ProductionPlan } from "@/lib/db/types";
import { outletTransferSchema, stockCountSchema, wastageLogSchema } from "@/lib/input/validation";
import { createServerSupabaseClient, type ServerSupabaseClient } from "@/lib/supabase/server";

export async function getOperationDashboard(client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { source: "static" as const, productionPlans, inventoryItems };

  const [{ data: plans }, { data: items }] = await Promise.all([
    supabase.from("production_plans").select("*").order("created_at", { ascending: false }).limit(20),
    supabase.from("inventory_items").select("*").eq("active", true).limit(50)
  ]);

  return { source: "supabase" as const, productionPlans: plans ?? [], inventoryItems: items ?? [] };
}

export async function createProductionPlan(input: Partial<ProductionPlan>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { ...input, status: "draft" };
  const { data, error } = await supabase.from("production_plans").insert({ ...input, status: "draft" }).select().single();
  if (error) throw error;
  return data;
}

export async function createProductionBatch(input: Partial<ProductionBatch>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return input;
  const { data, error } = await supabase.from("production_batches").insert(input).select().single();
  if (error) throw error;
  return data;
}

export async function logBatchItems(items: Array<Partial<BatchItem>>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return items;
  const { data, error } = await supabase.from("batch_items").insert(items).select();
  if (error) throw error;
  return data ?? [];
}

export async function createOutletTransfer(input: unknown, client?: ServerSupabaseClient | null) {
  const parsed = outletTransferSchema.parse(input);
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { ...parsed, status: "draft" };
  const { data, error } = await supabase.from("outlet_transfers").insert({
    transfer_ref: parsed.transferRef,
    from_outlet_id: parsed.fromOutletId,
    to_outlet_id: parsed.toOutletId,
    status: "draft"
  }).select().single();
  if (error) throw error;
  return data;
}

export async function receiveOutletTransfer(transferId: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase.from("outlet_transfers").update({ status: "received", received_at: new Date().toISOString() }).eq("id", transferId).select().single();
  if (error) throw error;
  return data;
}

export async function recordStockCount(input: unknown, client?: ServerSupabaseClient | null) {
  const parsed = stockCountSchema.parse(input);
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return parsed;
  const { data, error } = await supabase.from("stock_counts").insert({
    inventory_item_id: parsed.inventoryItemId,
    outlet_id: parsed.outletId,
    quantity: parsed.quantity,
    counted_by: parsed.countedBy,
    notes: parsed.notes
  }).select().single();
  if (error) throw error;
  await createInventoryMovement({
    inventory_item_id: parsed.inventoryItemId,
    outlet_id: parsed.outletId,
    movement_type: "stock_count",
    quantity: parsed.quantity,
    reference_type: "stock_counts",
    reference_id: data.id,
    created_by: parsed.countedBy
  }, supabase);
  return data;
}

export async function createInventoryMovement(input: Partial<InventoryMovement>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return input;
  const { data, error } = await supabase.from("inventory_movements").insert(input).select().single();
  if (error) throw error;
  return data;
}

export async function logWastage(input: unknown, client?: ServerSupabaseClient | null) {
  const parsed = wastageLogSchema.parse(input);
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return parsed;
  const { data, error } = await supabase.from("wastage_logs").insert({
    outlet_id: parsed.outletId,
    product_id: parsed.productId,
    log_date: parsed.logDate,
    quantity: parsed.quantity,
    reason: parsed.reason,
    logged_by: parsed.loggedBy
  }).select().single();
  if (error) throw error;
  return data;
}
