import "server-only";

import { importBatches, importReviewRows, rawFeedMeRows } from "@/data/onesystem";
import type { FeedMeImportRow } from "@/lib/input/validation";
import { feedMeImportRowSchema, validateFeedMeImportRows } from "@/lib/input/validation";
import { logActivity } from "@/lib/onesystem/shared";
import { createServerSupabaseClient, type ServerSupabaseClient } from "@/lib/supabase/server";

type RawImportRow = Record<string, unknown>;

function isSupabaseSetupError(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }

  const maybeError = error as { code?: unknown; message?: unknown };
  return maybeError.code === "PGRST106" || String(maybeError.message ?? "").includes("Invalid schema");
}

function staticImportDashboard() {
  return {
    source: "static" as const,
    batches: importBatches,
    reviewRows: importReviewRows
  };
}

export async function getImportDashboard(client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();

  if (!supabase) {
    return staticImportDashboard();
  }

  const { data: batches, error: batchError } = await supabase
    .from("import_batches")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(20);

  if (batchError && isSupabaseSetupError(batchError)) {
    return staticImportDashboard();
  }

  if (batchError) {
    throw batchError;
  }

  const activeBatch = batches?.[0];
  const { data: rows, error: rowError } = activeBatch
    ? await supabase.from("import_rows").select("*").eq("import_batch_id", activeBatch.id).order("row_number")
    : { data: [], error: null };

  if (rowError && isSupabaseSetupError(rowError)) {
    return staticImportDashboard();
  }

  if (rowError) {
    throw rowError;
  }

  return {
    source: "supabase" as const,
    batches: batches ?? [],
    reviewRows: rows ?? []
  };
}

export async function createImportBatch(
  sourceSystem: string,
  importType: string,
  fileName?: string,
  uploadedBy?: string,
  client?: ServerSupabaseClient | null
) {
  const supabase = client ?? createServerSupabaseClient();

  if (!supabase) {
    return null;
  }

  const { data: file, error: fileError } = fileName
    ? await supabase
        .from("imported_files")
        .insert({ source_system: sourceSystem, file_name: fileName, uploaded_by: uploadedBy })
        .select()
        .single()
    : { data: null, error: null };

  if (fileError) {
    throw fileError;
  }

  const { data, error } = await supabase
    .from("import_batches")
    .insert({
      imported_file_id: typeof file?.id === "string" ? file.id : undefined,
      import_type: importType,
      source_system: sourceSystem,
      status: "uploaded"
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  await logActivity("import.batch_created", "import_batches", data.id, { sourceSystem, importType }, uploadedBy, supabase);

  return data;
}

export async function parseImportRows(
  batchId: string,
  rawRows: RawImportRow[],
  client?: ServerSupabaseClient | null
) {
  const supabase = client ?? createServerSupabaseClient();

  if (!supabase) {
    return validateFeedMeImportRows(rawRows);
  }

  const rows = rawRows.map((row, index) => ({
    import_batch_id: batchId,
    source_row_id: typeof row.sourceRowId === "string" ? row.sourceRowId : undefined,
    row_number: index + 1,
    raw_data: row,
    status: "uploaded" as const
  }));

  const { data, error } = await supabase.from("import_rows").insert(rows).select();

  if (error) {
    throw error;
  }

  await supabase.from("import_batches").update({ total_rows: rows.length }).eq("id", batchId);

  return data ?? [];
}

export async function applyFieldMapping(batchId: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("import_batches")
    .update({ status: "mapped" })
    .eq("id", batchId)
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function validateImportBatch(batchId: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();

  if (!supabase) {
    return validateFeedMeImportRows(rawFeedMeRows);
  }

  const { data: rows, error } = await supabase.from("import_rows").select("*").eq("import_batch_id", batchId);

  if (error) {
    throw error;
  }

  let acceptedRows = 0;
  let rejectedRows = 0;

  for (const row of rows ?? []) {
    const parsed = feedMeImportRowSchema.safeParse(row.raw_data);
    const status = parsed.success ? "accepted" : "rejected";
    acceptedRows += parsed.success ? 1 : 0;
    rejectedRows += parsed.success ? 0 : 1;

    await supabase
      .from("import_rows")
      .update({
        normalized_data: parsed.success ? parsed.data : null,
        status
      })
      .eq("id", row.id);

    if (!parsed.success) {
      await supabase.from("validation_errors").insert(
        parsed.error.issues.map((issue) => ({
          import_row_id: row.id,
          field_name: issue.path.join(".") || null,
          error_code: "VALIDATION_ERROR",
          message: issue.message
        }))
      );
    }
  }

  await supabase
    .from("import_batches")
    .update({ status: "reviewed", accepted_rows: acceptedRows, rejected_rows: rejectedRows })
    .eq("id", batchId);

  return { acceptedRows, rejectedRows };
}

export async function approveAcceptedRows(batchId: string, approvedBy?: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("import_batches")
    .update({ status: "accepted", approved_by: approvedBy, approved_at: new Date().toISOString() })
    .eq("id", batchId)
    .select()
    .single();

  if (error) {
    throw error;
  }

  await logActivity("import.accepted_rows_approved", "import_batches", batchId, {}, approvedBy, supabase);

  return data;
}

export async function promoteRowsToFinalTables(batchId: string, client?: ServerSupabaseClient | null) {
  const supabase = client ?? createServerSupabaseClient();

  if (!supabase) {
    return [];
  }

  const { data: rows, error } = await supabase
    .from("import_rows")
    .select("*")
    .eq("import_batch_id", batchId)
    .eq("status", "accepted");

  if (error) {
    throw error;
  }

  const promoted = [];

  for (const row of rows ?? []) {
    const parsed = feedMeImportRowSchema.safeParse(row.normalized_data ?? row.raw_data);
    if (!parsed.success) {
      continue;
    }

    const sale = await promoteFeedMeRow(batchId, row.id, parsed.data, supabase);
    promoted.push(sale);
  }

  return promoted;
}

async function promoteFeedMeRow(
  batchId: string,
  sourceRowId: string,
  row: FeedMeImportRow,
  supabase: ServerSupabaseClient
) {
  const { data: outlet, error: outletError } = await supabase
    .from("outlets")
    .select("*")
    .eq("name", row.outlet)
    .single();

  if (outletError) {
    throw outletError;
  }

  const { data, error } = await supabase
    .from("feedme_daily_sales")
    .insert({
      outlet_id: outlet.id,
      generic_import_batch_id: batchId,
      source_system: "FeedMe",
      source_row_id: sourceRowId,
      date: row.date,
      total_sales: row.totalSales,
      cash: row.cash,
      card: row.card,
      tng: row.tng,
      duitnow: row.duitnow,
      other: row.other,
      status: "pending"
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}
