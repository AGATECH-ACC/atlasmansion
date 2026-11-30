import "server-only";

import type { FinanceCorrection, Payout, SupplierBill } from "@/lib/db/types";
import { expenseDraftSchema, type FeedMeImportRow } from "@/lib/input/validation";
import { requestApproval } from "@/lib/onesystem/shared";
import { createServerSupabaseClient, type ServerSupabaseClient } from "@/lib/supabase/server";

export async function getFinanceDashboard(client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();

  if (!supabase) {
    throw new Error("Connect to finance to load the live report.");
  }

  const { data, error } = await supabase.from("company_pnl_monthly").select("*").eq("company_key", "combined");
  if (error) throw error;
  const rows = data ?? [];
  const sum = (key: "total_revenue" | "total_expenses" | "net_profit" | "outstanding_ar") => rows.reduce((n, r) => n + Number(r[key]), 0);
  return { source: "supabase" as const, financials: { revenue: sum("total_revenue"), expensesTotal: sum("total_expenses"), netProfit: sum("net_profit"), outstandingAR: sum("outstanding_ar"), mainRevenue: 0, kioskRevenue: 0, cateringCollected: 0, debtExposure: 0 }, expenses: [] };

}

export function validateFeedMeTotals(row: FeedMeImportRow) {
  const methodTotal = row.cash + row.card + row.tng + row.duitnow + row.other;
  return Math.abs(methodTotal - row.totalSales) <= 0.01;
}

export async function importFeedMeSales(rows: FeedMeImportRow[]) {
  return rows.map((row) => ({ row, valid: validateFeedMeTotals(row) }));
}

export async function approveDailySales(saleId: string, approvedBy?: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("feedme_daily_sales")
    .update({ status: "approved", approved_by: approvedBy, approved_at: new Date().toISOString() })
    .eq("id", saleId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function createExpenseDraft(input: unknown, enteredBy?: string, client?: ServerSupabaseClient | null) {
  const parsed = expenseDraftSchema.parse(input);
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { ...parsed, status: "draft" as const };

  const { data, error } = await supabase
    .from("expenses")
    .insert({
      date: parsed.date,
      category: parsed.category,
      amount: parsed.amount,
      description: parsed.description,
      receipt_url: parsed.receiptFile,
      status: "draft",
      entered_by: enteredBy
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function approveExpense(expenseId: string, approvedBy?: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("expenses")
    .update({ status: "approved", approved_by: approvedBy, approved_at: new Date().toISOString() })
    .eq("id", expenseId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function createSupplierBill(input: Partial<SupplierBill>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { ...input, status: "draft" };

  const { data, error } = await supabase.from("supplier_bills").insert({ ...input, status: "draft" }).select().single();
  if (error) throw error;
  return data;
}

export async function preparePayout(input: Partial<Payout>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { ...input, status: "draft" };

  const { data, error } = await supabase.from("payouts").insert({ ...input, status: "draft" }).select().single();
  if (error) throw error;
  return data;
}

export async function approvePayout(payoutId: string, approvedBy?: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("payouts")
    .update({ status: "approved", approved_by: approvedBy, approved_at: new Date().toISOString() })
    .eq("id", payoutId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function generateMonthCloseSnapshot(monthStart: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) throw new Error("Connect to finance before preparing a month close.");
  const { data, error } = await supabase.from("monthly_closes").upsert({ month_start: monthStart, status: "draft" }, { onConflict: "month_start" }).select().single();
  if (error) throw error;
  return data;

}

export async function approveMonthClose(monthCloseId: string, closedBy?: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("monthly_closes")
    .update({ status: "approved", closed_by: closedBy, closed_at: new Date().toISOString() })
    .eq("id", monthCloseId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function createFinanceCorrection(input: Partial<FinanceCorrection>, requestedBy?: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { ...input, status: "pending" };

  const { data, error } = await supabase
    .from("finance_corrections")
    .insert({ ...input, status: "pending", requested_by: requestedBy })
    .select()
    .single();
  if (error) throw error;
  await requestApproval("finance_corrections", String(data.id), requestedBy, supabase);
  return data;
}
