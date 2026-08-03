import "server-only";

import { cateringJobs, getFinancials } from "@/data/onesystem";
import type { CateringJob, Client, Enquiry, Invoice, Quotation, QuotationItem } from "@/lib/db/types";
import { cateringPaymentSchema } from "@/lib/input/validation";
import { createServerSupabaseClient, type ServerSupabaseClient } from "@/lib/supabase/server";

export async function getSalesDashboard(client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();

  if (!supabase) {
    return {
      source: "static" as const,
      jobs: cateringJobs,
      outstandingAR: getFinancials().outstandingAR,
      unpaidJobs: cateringJobs.filter((job) => !job.depositPaid || !job.balancePaid).length
    };
  }

  const { data: jobs, error } = await supabase.from("catering_jobs").select("*").order("created_at", { ascending: false });
  if (error) throw error;

  const outstandingAR = (jobs ?? []).reduce((sum, job) => {
    const depositDue = job.deposit_paid_at ? 0 : Number(job.deposit_amount ?? 0);
    const balanceDue = job.balance_paid_at ? 0 : Number(job.balance_amount ?? 0);
    return sum + depositDue + balanceDue;
  }, 0);

  return {
    source: "supabase" as const,
    jobs: jobs ?? [],
    outstandingAR,
    unpaidJobs: (jobs ?? []).filter((job) => !job.deposit_paid_at || !job.balance_paid_at).length
  };
}

export async function createClient(input: Partial<Client>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return input;
  const { data, error } = await supabase.from("clients").insert(input).select().single();
  if (error) throw error;
  return data;
}

export async function createEnquiry(input: Partial<Enquiry>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return input;
  const { data, error } = await supabase.from("enquiries").insert(input).select().single();
  if (error) throw error;
  return data;
}

export async function createCateringJob(input: Partial<CateringJob>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return input;
  const { data, error } = await supabase.from("catering_jobs").insert(input).select().single();
  if (error) throw error;
  return data;
}

export async function createQuotation(input: Partial<Quotation>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { ...input, status: "draft" };
  const { data, error } = await supabase.from("quotations").insert({ ...input, status: "draft" }).select().single();
  if (error) throw error;
  return data;
}

export async function addQuotationItems(items: Array<Partial<QuotationItem>>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return items;
  const { data, error } = await supabase.from("quotation_items").insert(items).select();
  if (error) throw error;
  return data ?? [];
}

export async function issueQuotationPdf(quotationId: string, pdfUrl: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { quotationId, pdfUrl };
  const { data, error } = await supabase.from("quotations").update({ pdf_url: pdfUrl, issued_at: new Date().toISOString() }).eq("id", quotationId).select().single();
  if (error) throw error;
  return data;
}

export async function recordDeposit(input: unknown, client?: ServerSupabaseClient | null) {
  const parsed = cateringPaymentSchema.parse(input);
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return parsed;
  const { data, error } = await supabase.from("catering_jobs").update({ deposit_paid_at: new Date().toISOString().slice(0, 10) }).eq("job_ref", parsed.jobRef).select().single();
  if (error) throw error;
  return data;
}

export async function recordBalance(input: unknown, client?: ServerSupabaseClient | null) {
  const parsed = cateringPaymentSchema.parse(input);
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return parsed;
  const { data, error } = await supabase.from("catering_jobs").update({ balance_paid_at: new Date().toISOString().slice(0, 10) }).eq("job_ref", parsed.jobRef).select().single();
  if (error) throw error;
  return data;
}

export async function issueInvoice(input: Partial<Invoice>, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();
  if (!supabase) return { ...input, status: "draft" };
  const { data, error } = await supabase.from("invoices").insert({ ...input, status: "draft" }).select().single();
  if (error) throw error;
  return data;
}
