"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  RiCheckboxCircleLine,
  RiDeleteBinLine,
  RiDownload2Line,
  RiEditLine,
  RiFileUploadLine,
  RiInformationLine,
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
import { fieldMappings, importBatches, importReviewRows, rawFeedMeRows } from "@/data/onesystem";
import type { Json } from "@/lib/db/types";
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
import { validateFeedMeImportRows, type FeedMeImportRow } from "@/lib/input/validation";

type ImportRowStatus = "accepted" | "rejected";
type ImportBatchStatus = "uploaded" | "reviewed" | "accepted" | "rejected";

type ImportBatchState = {
  id: string;
  remoteId?: string;
  remoteFileId?: string;
  batchRef: string;
  fileName: string;
  sourceSystem: string;
  importType: string;
  status: ImportBatchStatus;
  totalRows: number;
  acceptedRows: number;
  rejectedRows: number;
  promotedRows: number;
  createdAt: string;
};

type ImportRowState = {
  id: string;
  remoteId?: string;
  batchId: string;
  rowNumber: number;
  status: ImportRowStatus;
  rawData: Record<string, unknown>;
  normalizedData?: FeedMeImportRow;
  errors: string[];
};

type MappingState = {
  sourceField: string;
  targetField: string;
  status: string;
  example: string;
};

type RowDraft = {
  date: string;
  outlet: string;
  cash: string;
  card: string;
  tng: string;
  duitnow: string;
  other: string;
  totalSales: string;
};

type ImportGuide = {
  title: string;
  description: string;
  adminAction: string;
  route: string;
  blocks: string[];
};

const IMPORT_BATCHES_STORAGE_KEY = "atlas-maison-import-batches";
const IMPORT_ROWS_STORAGE_KEY = "atlas-maison-import-rows";
const IMPORT_MAPPINGS_STORAGE_KEY = "atlas-maison-import-mappings";
const IMPORT_ROUTE = "/finance/imports";
const IMPORT_SOURCE_TABLES = ["imported_files", "import_batches", "import_rows", "field_mappings", "validation_errors", "feedme_daily_sales"];

const emptyDraft: RowDraft = {
  date: "2026-06-14",
  outlet: "Main Outlet",
  cash: "0",
  card: "0",
  tng: "0",
  duitnow: "0",
  other: "0",
  totalSales: "0"
};

const sampleCsv = [
  "sourceRowId,date,outlet,cash,card,tng,duitnow,other,totalSales",
  ...rawFeedMeRows.map((row) =>
    [row.sourceRowId, row.date, row.outlet, row.cash, row.card, row.tng, row.duitnow, row.other, row.totalSales].join(",")
  )
].join("\n");

const importGuides: Record<string, ImportGuide> = {
  "source:FeedMe": {
    title: "FeedMe source",
    description: "Use this when the uploaded CSV comes from FeedMe POS daily sales export.",
    adminAction: "Admin can upload the CSV, validate outlet/date/payment totals, fix rejected rows, then approve clean rows into FeedMe sales staging.",
    route: "/finance/imports -> Command Center revenue and Finance P&L",
    blocks: ["CSV upload", "Row Review", "Import Batches", "Approve accepted rows"]
  },
  "source:Lark Base": {
    title: "Lark Base source",
    description: "Use this for legacy Lark/Base exports that need field mapping before they can become finance records.",
    adminAction: "Admin can upload the export, map source fields to system fields, export rejected rows, and keep the batch out of final reports until reviewed.",
    route: "/finance/imports -> Field Mapping Editor",
    blocks: ["Field Mapping Editor", "Import Batches", "Rejected row export"]
  },
  "source:Manual CSV": {
    title: "Manual CSV source",
    description: "Use this when staff paste or upload a hand-prepared CSV instead of a system export.",
    adminAction: "Admin can paste rows, choose the target import type, run validation, fix row data, and save reusable mapping templates.",
    route: "/finance/imports",
    blocks: ["Paste CSV rows", "Upload and review", "Fix selected row", "Save mapping template"]
  },
  "type:FeedMe Daily Sales": {
    title: "FeedMe Daily Sales import",
    description: "Validates daily outlet close data: date, outlet, payment methods, total sales and duplicate rows.",
    adminAction: "Admin can approve only accepted rows; rejected rows stay out of dashboards until fixed.",
    route: "/finance/imports -> / and /finance",
    blocks: ["Rows Uploaded", "Accepted Rows", "Rejected Rows", "P&L Safety"]
  },
  "type:Expense Import": {
    title: "Expense Import",
    description: "Use this for supplier bills or expense CSV files that should later be reviewed in Expense Control.",
    adminAction: "Admin can stage the file here, map fields, export errors, then handle final expense CRUD and receipt attachment in Finance Expenses.",
    route: "/finance/imports -> /finance/expenses",
    blocks: ["Field Mapping Editor", "Import Batches", "Expense Control"]
  },
  "type:Catering Jobs": {
    title: "Catering Jobs import",
    description: "Use this for catering pipeline rows such as job reference, client, event date, deposit, balance and status.",
    adminAction: "Admin can stage and validate job rows here, then manage live job edits from Catering CRM.",
    route: "/finance/imports -> /catering",
    blocks: ["Import Batches", "Row Review", "Catering CRM"]
  },
  "type:Legacy Import": {
    title: "Legacy Import",
    description: "Use this for old exports that do not perfectly match the new OneSystem schema yet.",
    adminAction: "Admin can preserve the batch, map fields gradually, and prevent incomplete rows from affecting finance reports.",
    route: "/finance/imports -> Field Mapping Editor",
    blocks: ["Field Mapping Editor", "Rejected row export", "P&L Safety"]
  },
  "action:file": {
    title: "Choose CSV file",
    description: "Select a real CSV file from the computer. The file content is loaded into the staging textarea before review.",
    adminAction: "Admin can inspect or edit the loaded rows before pressing Upload and review.",
    route: "/finance/imports",
    blocks: ["File picker", "Paste CSV rows"]
  },
  "action:paste": {
    title: "Paste CSV rows",
    description: "Paste CSV text directly when the file is small or copied from another system.",
    adminAction: "Admin can correct headers or row values here before validation runs.",
    route: "/finance/imports",
    blocks: ["Paste CSV rows", "Upload and review"]
  },
  "action:upload": {
    title: "Upload and review",
    description: "Creates an import batch, validates every row, separates accepted and rejected rows, and saves the batch locally or to Supabase when signed in.",
    adminAction: "Admin can then fix rejected rows, approve accepted rows, or export errors for cleanup.",
    route: "/finance/imports",
    blocks: ["Import Batches", "Row Review", "Approve accepted rows"]
  },
  "action:sample": {
    title: "Load sample CSV",
    description: "Loads a demo FeedMe CSV so admins can test the import workflow without choosing a file.",
    adminAction: "Admin can use it to verify validation, row fixing, approval, and route table updates.",
    route: "/finance/imports",
    blocks: ["CSV upload", "Row Review", "Import Batches"]
  }
};

function makeLocalId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `${prefix}-${Date.now().toString(36)}`;
}

function numberValue(value: unknown) {
  const parsed = Number(String(value ?? "").replace(/,/g, "").trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function toJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value)) as Json;
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-MY", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function seedBatches(): ImportBatchState[] {
  return importBatches.map((batch, index) => ({
    id: `import-seed-${index + 1}`,
    batchRef: batch.batchRef,
    fileName: batch.fileName,
    sourceSystem: batch.sourceSystem,
    importType: batch.sourceSystem === "FeedMe" ? "FeedMe Daily Sales" : "Legacy Import",
    status: batch.status === "mapping" ? "uploaded" : "reviewed",
    totalRows: batch.totalRows,
    acceptedRows: batch.acceptedRows,
    rejectedRows: batch.rejectedRows,
    promotedRows: 0,
    createdAt: "2026-06-14T00:00:00.000Z"
  }));
}

function seedRows(): ImportRowState[] {
  const batchId = "import-seed-1";

  return importReviewRows.map((row, index) => ({
    id: `import-row-seed-${index + 1}`,
    batchId,
    rowNumber: index + 1,
    status: row.status as ImportRowStatus,
    rawData: row.data as Record<string, unknown>,
    normalizedData: row.status === "accepted" ? row.data as FeedMeImportRow : undefined,
    errors: row.errors
  }));
}

function seedMappings(): MappingState[] {
  return fieldMappings.map((mapping) => ({
    sourceField: mapping.sourceField,
    targetField: mapping.targetField,
    status: mapping.status,
    example: mapping.example
  }));
}

function loadLocalState<T>(key: string, seed: T) {
  if (typeof window === "undefined") {
    return seed;
  }

  const raw = window.localStorage.getItem(key);

  if (!raw) {
    return seed;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    return seed;
  }
}

function saveLocalState<T>(key: string, value: T) {
  window.localStorage.setItem(key, JSON.stringify(value));
}

function splitCsvLine(line: string) {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (const char of line) {
    if (char === "\"") {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
      continue;
    }

    current += char;
  }

  cells.push(current.trim());
  return cells;
}

function normalizeHeader(header: string) {
  const key = header.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const aliases: Record<string, keyof FeedMeImportRow> = {
    sourcerowid: "sourceRowId",
    source_row_id: "sourceRowId",
    sourceid: "sourceRowId",
    source_id: "sourceRowId",
    row_id: "sourceRowId",
    date: "date",
    business_date: "date",
    outlet: "outlet",
    outlet_name: "outlet",
    cash: "cash",
    card: "card",
    tng: "tng",
    tng_ewallet: "tng",
    duitnow: "duitnow",
    duit_now: "duitnow",
    other: "other",
    total: "totalSales",
    totalsales: "totalSales",
    total_sales: "totalSales",
    grand_total: "totalSales"
  };

  return aliases[key] ?? key;
}

function parseCsv(text: string) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  if (lines.length < 2) {
    return [];
  }

  const headers = splitCsvLine(lines[0]).map(normalizeHeader);

  return lines.slice(1).map((line, index) => {
    const values = splitCsvLine(line);
    const row: Record<string, unknown> = {};

    headers.forEach((header, columnIndex) => {
      row[String(header)] = values[columnIndex] ?? "";
    });

    row.sourceRowId = String(row.sourceRowId || `csv-${index + 1}`);
    row.cash = numberValue(row.cash);
    row.card = numberValue(row.card);
    row.tng = numberValue(row.tng);
    row.duitnow = numberValue(row.duitnow);
    row.other = numberValue(row.other);
    row.totalSales = numberValue(row.totalSales);

    return row;
  });
}

function rowsFromRaw(batchId: string, rawRows: Record<string, unknown>[]): ImportRowState[] {
  return validateFeedMeImportRows(rawRows).map((row, index) => ({
    id: makeLocalId("import-row"),
    batchId,
    rowNumber: index + 1,
    status: row.status as ImportRowStatus,
    rawData: row.data as Record<string, unknown>,
    normalizedData: row.status === "accepted" ? row.data as FeedMeImportRow : undefined,
    errors: row.errors
  }));
}

function rowToDraft(row: ImportRowState): RowDraft {
  const data = row.normalizedData ?? row.rawData;

  return {
    date: String(data.date ?? ""),
    outlet: String(data.outlet ?? ""),
    cash: String(data.cash ?? 0),
    card: String(data.card ?? 0),
    tng: String(data.tng ?? 0),
    duitnow: String(data.duitnow ?? 0),
    other: String(data.other ?? 0),
    totalSales: String(data.totalSales ?? 0)
  };
}

function draftToRaw(row: ImportRowState, draft: RowDraft): Record<string, unknown> {
  return {
    sourceRowId: String(row.rawData.sourceRowId ?? row.rawData.source_row_id ?? row.id),
    date: draft.date,
    outlet: draft.outlet,
    cash: numberValue(draft.cash),
    card: numberValue(draft.card),
    tng: numberValue(draft.tng),
    duitnow: numberValue(draft.duitnow),
    other: numberValue(draft.other),
    totalSales: numberValue(draft.totalSales)
  };
}

function recomputeBatch(batch: ImportBatchState, rows: ImportRowState[]) {
  const relatedRows = rows.filter((row) => row.batchId === batch.id);

  return {
    ...batch,
    totalRows: relatedRows.length,
    acceptedRows: relatedRows.filter((row) => row.status === "accepted").length,
    rejectedRows: relatedRows.filter((row) => row.status === "rejected").length,
    status: relatedRows.some((row) => row.status === "rejected") ? "reviewed" as const : batch.status
  };
}

function importSummaryRecord(batch: ImportBatchState | undefined): EditableErpRecord {
  return {
    id: "IMPORT-CLEANUP",
    title: batch?.batchRef ?? "Import cleanup",
    subtitle: batch
      ? `${batch.totalRows} rows, ${batch.acceptedRows} accepted, ${batch.rejectedRows} need review`
      : "No active import batch",
    status: batch?.rejectedRows ? "Review" : batch?.status === "accepted" ? "Accepted" : "Ready",
    owner: batch?.rejectedRows ? "Manager" : "Owner",
    nextAction: batch?.rejectedRows ? "Fix rejected rows" : "Approve accepted rows",
    editableBy: "Manager",
    lockState: batch?.status === "accepted" ? "Accepted rows promoted" : "Staged only",
    amount: batch ? `${batch.totalRows} rows` : "0 rows",
    updatedAt: new Date().toISOString(),
    source: "admin"
  };
}

function exportRejectedRows(rows: ImportRowState[]) {
  const rejectedRows = rows.filter((row) => row.status === "rejected");
  const header = "rowNumber,sourceRowId,date,outlet,cash,card,tng,duitnow,other,totalSales,errors";
  const body = rejectedRows.map((row) => {
    const data = row.rawData;
    return [
      row.rowNumber,
      data.sourceRowId ?? "",
      data.date ?? "",
      data.outlet ?? "",
      data.cash ?? "",
      data.card ?? "",
      data.tng ?? "",
      data.duitnow ?? "",
      data.other ?? "",
      data.totalSales ?? "",
      `"${row.errors.join("; ")}"`
    ].join(",");
  });

  return [header, ...body].join("\n");
}

function NativeSelect({
  value,
  onChange,
  children,
  label
}: {
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  label: string;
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

function GuideButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button
      aria-label={label}
      className="size-9 rounded-full"
      onClick={onClick}
      size="icon"
      type="button"
      variant="outline"
    >
      <RiInformationLine className="size-4" />
    </Button>
  );
}

export function ImportCleanupConsole() {
  const [batches, setBatches] = useState<ImportBatchState[]>(() => seedBatches());
  const [rows, setRows] = useState<ImportRowState[]>(() => seedRows());
  const [mappings, setMappings] = useState<MappingState[]>(() => seedMappings());
  const [sourceSystem, setSourceSystem] = useState("FeedMe");
  const [importType, setImportType] = useState("FeedMe Daily Sales");
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState("manual-feedme.csv");
  const [fileInputKey, setFileInputKey] = useState(0);
  const [uploadFormOpen, setUploadFormOpen] = useState(false);
  const [mappingFormOpen, setMappingFormOpen] = useState(false);
  const [selectedBatchId, setSelectedBatchId] = useState(seedBatches()[0]?.id ?? "");
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [rowDraft, setRowDraft] = useState<RowDraft>(emptyDraft);
  const [newMapping, setNewMapping] = useState<MappingState>({ sourceField: "", targetField: "", status: "Mapped", example: "" });
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase import sync ready" : "Local import workspace active");
  const [activeGuideKey, setActiveGuideKey] = useState<string | null>(null);
  const activeGuide = activeGuideKey ? importGuides[activeGuideKey] : null;

  function showGuide(key: string) {
    setActiveGuideKey(key);
  }

  function updateSourceSystem(value: string) {
    setSourceSystem(value);
    showGuide(`source:${value}`);
  }

  function updateImportType(value: string) {
    setImportType(value);
    showGuide(`type:${value}`);
  }

  useEffect(() => {
    const localBatches = loadLocalState(IMPORT_BATCHES_STORAGE_KEY, seedBatches());
    const localRows = loadLocalState(IMPORT_ROWS_STORAGE_KEY, seedRows());
    const localMappings = loadLocalState(IMPORT_MAPPINGS_STORAGE_KEY, seedMappings());

    setBatches(localBatches);
    setRows(localRows);
    setMappings(localMappings);
    setSelectedBatchId(localBatches[0]?.id ?? "");

    async function loadRemoteImports() {
      const supabase = createBrowserSupabaseClient();

      if (!supabase) return;

      const session = await getSupabaseSession(supabase);

      if (!session) {
        setSyncStatus("Local import workspace active. Sign in for Supabase sync.");
        return;
      }

      const { data: remoteBatches, error: batchError } = await supabase
        .from("import_batches")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(12);

      if (batchError) {
        setSyncStatus("Local import workspace active. Apply import table schema/RLS.");
        return;
      }

      if (!remoteBatches?.length) {
        setSyncStatus("Supabase ready. First upload will sync.");
        return;
      }

      const nextBatches: ImportBatchState[] = remoteBatches.map((batch) => ({
        id: batch.id,
        remoteId: batch.id,
        remoteFileId: batch.imported_file_id ?? undefined,
        batchRef: `IMP-${batch.source_system}-${new Date(batch.created_at).toISOString().slice(0, 10)}`,
        fileName: batch.imported_file_id ?? "Supabase import file",
        sourceSystem: batch.source_system,
        importType: batch.import_type,
        status: batch.status as ImportBatchStatus,
        totalRows: batch.total_rows,
        acceptedRows: batch.accepted_rows,
        rejectedRows: batch.rejected_rows,
        promotedRows: 0,
        createdAt: batch.created_at
      }));
      const activeBatch = nextBatches[0];
      const { data: remoteRows, error: rowError } = await supabase
        .from("import_rows")
        .select("*")
        .eq("import_batch_id", activeBatch.remoteId ?? activeBatch.id)
        .order("row_number");

      if (rowError) {
        setSyncStatus("Batches loaded. Import rows need schema/RLS.");
        return;
      }

      const nextRows: ImportRowState[] = (remoteRows ?? []).map((row) => ({
        id: row.id,
        remoteId: row.id,
        batchId: activeBatch.id,
        rowNumber: row.row_number,
        status: row.status === "accepted" ? "accepted" : "rejected",
        rawData: row.raw_data as Record<string, unknown>,
        normalizedData: row.normalized_data as FeedMeImportRow | undefined,
        errors: row.status === "accepted" ? [] : ["Review this row before approval."]
      }));

      setBatches(nextBatches);
      setRows(nextRows);
      setSelectedBatchId(activeBatch.id);
      saveLocalState(IMPORT_BATCHES_STORAGE_KEY, nextBatches);
      saveLocalState(IMPORT_ROWS_STORAGE_KEY, nextRows);
      publishImportSummary(activeBatch);
      setSyncStatus("Imports loaded from Supabase");
    }

    void loadRemoteImports();
  }, []);

  const selectedBatch = useMemo(
    () => batches.find((batch) => batch.id === selectedBatchId) ?? batches[0],
    [batches, selectedBatchId]
  );
  const visibleRows = useMemo(
    () => rows.filter((row) => row.batchId === selectedBatch?.id),
    [rows, selectedBatch]
  );
  const rejectedRows = visibleRows.filter((row) => row.status === "rejected");
  const acceptedRows = visibleRows.filter((row) => row.status === "accepted");

  function persist(nextBatches: ImportBatchState[], nextRows: ImportRowState[]) {
    setBatches(nextBatches);
    setRows(nextRows);
    saveLocalState(IMPORT_BATCHES_STORAGE_KEY, nextBatches);
    saveLocalState(IMPORT_ROWS_STORAGE_KEY, nextRows);
    publishImportSummary(nextBatches.find((batch) => batch.id === selectedBatchId) ?? nextBatches[0]);
  }

  function publishImportSummary(batch: ImportBatchState | undefined) {
    const records = loadLocalErpRecords(IMPORT_ROUTE, []);
    const record = importSummaryRecord(batch);
    const merged = [record, ...records.filter((item) => item.id !== record.id)];
    saveLocalErpRecords(IMPORT_ROUTE, merged);
    return record;
  }

  async function syncBatchToSupabase(batch: ImportBatchState, batchRows: ImportRowState[], sourceFileName: string) {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setSyncStatus("Saved locally. Add Supabase env to sync imports.");
      return { batch, rows: batchRows };
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setSyncStatus("Saved locally. Sign in for Supabase import sync.");
      return { batch, rows: batchRows };
    }

    const { data: importedFile, error: fileError } = await supabase
      .from("imported_files")
      .insert({
        source_system: batch.sourceSystem,
        file_name: sourceFileName,
        status: "uploaded"
      })
      .select()
      .single();

    if (fileError) {
      setSyncStatus("Saved locally. Supabase imported_files write pending.");
      return { batch, rows: batchRows };
    }

    const { data: remoteBatch, error: batchError } = await supabase
      .from("import_batches")
      .insert({
        imported_file_id: String(importedFile.id),
        import_type: batch.importType,
        source_system: batch.sourceSystem,
        status: batch.status,
        total_rows: batch.totalRows,
        accepted_rows: batch.acceptedRows,
        rejected_rows: batch.rejectedRows,
        reviewed_at: new Date().toISOString()
      })
      .select()
      .single();

    if (batchError) {
      setSyncStatus("Saved locally. Supabase import_batches write pending.");
      return { batch, rows: batchRows };
    }

    const rowsForInsert = batchRows.map((row) => ({
      import_batch_id: String(remoteBatch.id),
      source_row_id: String(row.rawData.sourceRowId ?? row.id),
      row_number: row.rowNumber,
      raw_data: toJson(row.rawData),
      normalized_data: row.normalizedData ? toJson(row.normalizedData) : null,
      status: row.status,
      target_table: row.status === "accepted" ? "feedme_daily_sales" : null
    }));
    const { data: remoteRows, error: rowsError } = await supabase.from("import_rows").insert(rowsForInsert).select();

    if (rowsError) {
      setSyncStatus("Batch saved. Supabase import_rows write pending.");
      return { batch: { ...batch, remoteId: remoteBatch.id }, rows: batchRows };
    }

    const nextRows = batchRows.map((row) => {
      const remoteRow = remoteRows?.find((item) => Number(item.row_number) === row.rowNumber);
      return remoteRow ? { ...row, remoteId: String(remoteRow.id) } : row;
    });

    const validationRows = nextRows.flatMap((row) =>
      row.status === "rejected" && row.remoteId
        ? row.errors.map((error) => ({
            import_row_id: row.remoteId,
            field_name: null,
            error_code: "VALIDATION_ERROR",
            message: error
          }))
        : []
    );

    if (validationRows.length) {
      await supabase.from("validation_errors").insert(validationRows);
    }

    const syncedBatch = { ...batch, remoteId: String(remoteBatch.id), remoteFileId: String(importedFile.id) };
    const record = publishImportSummary(syncedBatch);
    const erpResult = await upsertSupabaseErpRecord(supabase, IMPORT_ROUTE, record, IMPORT_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, IMPORT_ROUTE, "import_batch_uploaded", record, IMPORT_SOURCE_TABLES);
    }

    setSyncStatus("Import batch saved to Supabase");
    return { batch: syncedBatch, rows: nextRows };
  }

  async function deleteRemoteBatch(batch: ImportBatchState, fallbackBatch?: ImportBatchState) {
    const supabase = createBrowserSupabaseClient();

    if (!supabase) {
      setSyncStatus("Import batch deleted locally. Add Supabase env to sync delete.");
      return;
    }

    const session = await getSupabaseSession(supabase);

    if (!session) {
      setSyncStatus("Import batch deleted locally. Sign in for Supabase delete.");
      return;
    }

    if (batch.remoteId) {
      await supabase.from("feedme_daily_sales").delete().eq("generic_import_batch_id", batch.remoteId);
      await supabase.from("import_batches").delete().eq("id", batch.remoteId);
    }

    if (batch.remoteFileId) {
      await supabase.from("imported_files").delete().eq("id", batch.remoteFileId);
    }

    if (fallbackBatch) {
      const record = publishImportSummary(fallbackBatch);
      const erpResult = await upsertSupabaseErpRecord(supabase, IMPORT_ROUTE, record, IMPORT_SOURCE_TABLES);

      if (erpResult.ok) {
        await logSupabaseErpRecordAction(supabase, IMPORT_ROUTE, "import_batch_deleted", record, IMPORT_SOURCE_TABLES);
      }
    } else {
      await deleteSupabaseErpRecord(supabase, "IMPORT-CLEANUP");
      await logSupabaseErpRecordAction(supabase, IMPORT_ROUTE, "import_batch_deleted", importSummaryRecord(undefined), IMPORT_SOURCE_TABLES);
    }

    setSyncStatus("Import batch deleted from Supabase.");
  }

  async function uploadImport() {
    const rawRows = parseCsv(csvText);

    if (!rawRows.length) {
      setSyncStatus("Paste or choose a CSV with headers before upload.");
      return;
    }

    const batchId = makeLocalId("import");
    const nextRows = rowsFromRaw(batchId, rawRows);
    const nextBatch: ImportBatchState = {
      id: batchId,
      batchRef: `IMP-${sourceSystem.toUpperCase()}-${new Date().toISOString().slice(0, 10)}-${String(batches.length + 1).padStart(2, "0")}`,
      fileName,
      sourceSystem,
      importType,
      status: "reviewed",
      totalRows: nextRows.length,
      acceptedRows: nextRows.filter((row) => row.status === "accepted").length,
      rejectedRows: nextRows.filter((row) => row.status === "rejected").length,
      promotedRows: 0,
      createdAt: new Date().toISOString()
    };
    const synced = await syncBatchToSupabase(nextBatch, nextRows, fileName);
    const batchWithRemote = synced.batch;
    const rowsWithRemote = synced.rows.map((row) => ({ ...row, batchId: batchWithRemote.id }));
    const nextBatches = [batchWithRemote, ...batches];
    const allRows = [...rowsWithRemote, ...rows];

    setSelectedBatchId(batchWithRemote.id);
    persist(nextBatches, allRows);
    setCsvText("");
    setFileInputKey((current) => current + 1);
    setUploadFormOpen(false);
  }

  function openUploadImport() {
    setUploadFormOpen(true);
  }

  function closeUploadImport() {
    setUploadFormOpen(false);
  }

  async function deleteBatch(batch: ImportBatchState) {
    if (!(await confirmDestructiveAction({ itemName: `import batch ${batch.batchRef}` }))) return;

    const nextBatches = batches.filter((item) => item.id !== batch.id);
    const nextRows = rows.filter((row) => row.batchId !== batch.id);
    const fallbackBatch = nextBatches[0];

    setBatches(nextBatches);
    setRows(nextRows);
    setSelectedBatchId(fallbackBatch?.id ?? "");
    saveLocalState(IMPORT_BATCHES_STORAGE_KEY, nextBatches);
    saveLocalState(IMPORT_ROWS_STORAGE_KEY, nextRows);
    publishImportSummary(fallbackBatch);
    setSyncStatus("Import batch deleted locally.");
    void deleteRemoteBatch(batch, fallbackBatch);
  }

  function openMappingForm() {
    setNewMapping({ sourceField: "", targetField: "", status: "Mapped", example: "" });
    setMappingFormOpen(true);
  }

  function closeMappingForm() {
    setMappingFormOpen(false);
    setNewMapping({ sourceField: "", targetField: "", status: "Mapped", example: "" });
  }

  async function readCsvFile(file: File | null) {
    if (!file) return;

    setFileName(file.name);
    setCsvText(await file.text());
  }

  function startFix(row: ImportRowState) {
    setEditingRowId(row.id);
    setRowDraft(rowToDraft(row));
  }

  async function saveRowFix() {
    const currentRow = rows.find((row) => row.id === editingRowId);

    if (!currentRow || !selectedBatch) return;

    const rawRow = draftToRaw(currentRow, rowDraft);
    const [validated] = validateFeedMeImportRows([rawRow]);
    const nextRow: ImportRowState = {
      ...currentRow,
      rawData: rawRow,
      normalizedData: validated.status === "accepted" ? validated.data as FeedMeImportRow : undefined,
      status: validated.status as ImportRowStatus,
      errors: validated.errors
    };
    const nextRows = rows.map((row) => (row.id === nextRow.id ? nextRow : row));
    const updatedBatch = recomputeBatch(selectedBatch, nextRows);
    const nextBatches = batches.map((batch) => (batch.id === updatedBatch.id ? updatedBatch : batch));

    persist(nextBatches, nextRows);
    setEditingRowId(null);
    setRowDraft(emptyDraft);

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (supabase && session && nextRow.remoteId) {
      await supabase
        .from("import_rows")
        .update({
          raw_data: toJson(nextRow.rawData),
          normalized_data: nextRow.normalizedData ? toJson(nextRow.normalizedData) : null,
          status: nextRow.status
        })
        .eq("id", nextRow.remoteId);

      if (selectedBatch.remoteId) {
        await supabase
          .from("import_batches")
          .update({
            total_rows: updatedBatch.totalRows,
            accepted_rows: updatedBatch.acceptedRows,
            rejected_rows: updatedBatch.rejectedRows,
            status: updatedBatch.status
          })
          .eq("id", selectedBatch.remoteId);
      }

      setSyncStatus("Row fix saved to Supabase");
    } else {
      setSyncStatus("Row fix saved locally.");
    }
  }

  async function approveBatch() {
    if (!selectedBatch) return;

    const currentBatch = recomputeBatch(selectedBatch, rows);
    const currentBatchRows = rows.filter((row) => row.batchId === currentBatch.id);
    const currentAcceptedRows = currentBatchRows.filter((row) => row.status === "accepted");
    const currentRejectedRows = currentBatchRows.filter((row) => row.status === "rejected");
    const approvedBatch = {
      ...currentBatch,
      status: "accepted" as const,
      promotedRows: currentAcceptedRows.length
    };
    const nextBatches = batches.map((batch) => (batch.id === approvedBatch.id ? approvedBatch : batch));

    persist(nextBatches, rows);

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session || !currentBatch.remoteId) {
      setSyncStatus("Accepted rows approved locally. Sign in for Supabase promotion.");
      return;
    }

    await supabase
      .from("import_batches")
      .update({
        status: "accepted",
        approved_at: new Date().toISOString(),
        accepted_rows: currentAcceptedRows.length,
        rejected_rows: currentRejectedRows.length
      })
      .eq("id", currentBatch.remoteId);

    const { data: outlets } = await supabase.from("outlets").select("*");
    const outletIdByName = new Map((outlets ?? []).map((outlet) => [outlet.name, outlet.id]));
    const salesRows = currentAcceptedRows
      .map((row) => row.normalizedData)
      .filter(Boolean)
      .map((row) => {
        const outletId = outletIdByName.get(row!.outlet);

        if (!outletId) return null;

        return {
          outlet_id: outletId,
          generic_import_batch_id: currentBatch.remoteId,
          source_system: currentBatch.sourceSystem,
          source_row_id: row!.sourceRowId,
          date: row!.date,
          total_sales: row!.totalSales,
          cash: row!.cash,
          card: row!.card,
          tng: row!.tng,
          duitnow: row!.duitnow,
          other: row!.other,
          status: "pending" as const
        };
      })
      .filter(Boolean);

    if (salesRows.length) {
      await supabase.from("feedme_daily_sales").upsert(salesRows, { onConflict: "outlet_id,date" });
    }

    const record = publishImportSummary(approvedBatch);
    const erpResult = await upsertSupabaseErpRecord(supabase, IMPORT_ROUTE, record, IMPORT_SOURCE_TABLES);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, IMPORT_ROUTE, "accepted_rows_approved", record, IMPORT_SOURCE_TABLES);
    }

    setSyncStatus(`Approved ${currentAcceptedRows.length} accepted rows into FeedMe sales staging.`);
  }

  async function saveMappingTemplate() {
    const cleanMapping = {
      sourceField: newMapping.sourceField.trim(),
      targetField: newMapping.targetField.trim(),
      status: newMapping.status.trim() || "Mapped",
      example: newMapping.example.trim()
    };

    if (!cleanMapping.sourceField || !cleanMapping.targetField) {
      setSyncStatus("Enter source and target fields before saving a mapping.");
      return;
    }

    const nextMappings = [cleanMapping, ...mappings.filter((mapping) => mapping.sourceField !== cleanMapping.sourceField)];
    setMappings(nextMappings);
    saveLocalState(IMPORT_MAPPINGS_STORAGE_KEY, nextMappings);
    setNewMapping({ sourceField: "", targetField: "", status: "Mapped", example: "" });
    setMappingFormOpen(false);

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session) {
      setSyncStatus("Mapping template saved locally.");
      return;
    }

    await supabase.from("field_mappings").upsert({
      source_system: sourceSystem,
      import_type: importType,
      source_field: cleanMapping.sourceField,
      target_field: cleanMapping.targetField,
      transform_rule: cleanMapping.status,
      required: true
    }, { onConflict: "client_key,source_system,import_type,source_field" });

    setSyncStatus("Mapping template saved to Supabase");
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="import-cleanup-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>Import Cleanup Console</CardTitle>
            <CardDescription>
              Upload CSV files, fix rejected rows, approve accepted rows and push clean FeedMe sales into the command center.
            </CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-4 md:grid-cols-4">
          <MetricCard detail="Active staged import" label="Rows Uploaded" value={`${selectedBatch?.totalRows ?? 0}`} />
          <MetricCard detail="Ready for approval" label="Accepted Rows" tone="good" value={`${selectedBatch?.acceptedRows ?? 0}`} />
          <MetricCard detail="Needs user review" label="Rejected Rows" tone="warn" value={`${selectedBatch?.rejectedRows ?? 0}`} />
          <MetricCard detail="Approved rows promoted" label="P&L Safety" tone="good" value={selectedBatch?.status === "accepted" ? "Released" : "Protected"} />
        </section>

        <FormDialog
          badge="Upload import"
          closeLabel="Close import upload"
          description="Upload CSV files, paste rows, review validation and create an import batch."
          onClose={closeUploadImport}
          open={uploadFormOpen}
          title="Upload Import"
        >
          <section className="grid gap-3 rounded-2xl border bg-background p-4 xl:grid-cols-[220px_260px_1fr_auto]">
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <NativeSelect label="Source system" onChange={updateSourceSystem} value={sourceSystem}>
                <option>FeedMe</option>
                <option>Lark Base</option>
                <option>Manual CSV</option>
              </NativeSelect>
              <GuideButton label={`Show ${sourceSystem} source guide`} onClick={() => showGuide(`source:${sourceSystem}`)} />
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <NativeSelect label="Import type" onChange={updateImportType} value={importType}>
                <option>FeedMe Daily Sales</option>
                <option>Expense Import</option>
                <option>Catering Jobs</option>
                <option>Legacy Import</option>
              </NativeSelect>
              <GuideButton label={`Show ${importType} import guide`} onClick={() => showGuide(`type:${importType}`)} />
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <Input
                accept=".csv,text/csv"
                aria-label="Upload import CSV"
                key={fileInputKey}
                onChange={(event) => void readCsvFile(event.target.files?.[0] ?? null)}
                type="file"
              />
              <GuideButton label="Show CSV file guide" onClick={() => showGuide("action:file")} />
            </div>
            <Button className="gap-2" onClick={() => {
              showGuide("action:upload");
              void uploadImport();
            }} type="button">
              <RiFileUploadLine className="size-4" />
              Upload and review
            </Button>
            <div className="grid grid-cols-[1fr_auto] gap-2 xl:col-span-3">
              <Textarea
                aria-label="Paste import CSV"
                className="min-h-28"
                onFocus={() => showGuide("action:paste")}
                onChange={(event) => setCsvText(event.target.value)}
                placeholder="Paste CSV rows here"
                value={csvText}
              />
              <GuideButton label="Show paste CSV guide" onClick={() => showGuide("action:paste")} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => {
                showGuide("action:sample");
                setFileName("sample-feedme.csv");
                setCsvText(sampleCsv);
              }} type="button" variant="outline">
                Load sample CSV
              </Button>
              <Button onClick={closeUploadImport} type="button" variant="outline">Cancel</Button>
            </div>
          </section>
        </FormDialog>

        <FormDialog
          badge={activeGuide?.route}
          closeLabel="Close import guide"
          description={activeGuide?.description}
          onClose={() => setActiveGuideKey(null)}
          open={Boolean(activeGuide)}
          title={activeGuide?.title ?? "Import Guide"}
          widthClassName="max-w-xl"
        >
          {activeGuide ? (
            <>
              <div className="rounded-2xl bg-muted/50 p-4 text-sm">
                <div className="font-medium">What admin can do</div>
                <p className="mt-1 text-muted-foreground">{activeGuide.adminAction}</p>
              </div>
              <div className="mt-4">
                <div className="text-sm font-medium">Blocks involved</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {activeGuide.blocks.map((block) => (
                    <Badge key={block} variant="outline">{block}</Badge>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </FormDialog>

        <section className="grid gap-6 xl:grid-cols-[0.7fr_1.3fr]">
          <div className="grid gap-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-semibold">Import Batches</h3>
                <p className="text-sm text-muted-foreground">Select a batch, then fix or approve its rows.</p>
              </div>
              <Button className="gap-2" onClick={openUploadImport} type="button">
                <RiFileUploadLine className="size-4" />
                Upload import
              </Button>
            </div>
            <div className="grid gap-3">
              {batches.map((batch) => (
                <div
                  className={`rounded-2xl border p-4 transition ${batch.id === selectedBatch?.id ? "border-primary bg-primary/5" : "bg-background hover:bg-muted/50"}`}
                  key={batch.id}
                >
                  <button
                    className="w-full text-left"
                    onClick={() => setSelectedBatchId(batch.id)}
                    type="button"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-medium">{batch.batchRef}</div>
                        <p className="text-sm text-muted-foreground">{batch.sourceSystem} - {batch.fileName}</p>
                      </div>
                      <Badge>{batch.status}</Badge>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                      <span>{batch.totalRows} rows</span>
                      <span className="text-emerald-600">{batch.acceptedRows} accepted</span>
                      <span className="text-amber-700">{batch.rejectedRows} review</span>
                    </div>
                  </button>
                  <Button className="mt-3 gap-2" onClick={() => void deleteBatch(batch)} size="sm" type="button" variant="destructive">
                    <RiDeleteBinLine className="size-4" />
                    Delete batch
                  </Button>
                </div>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button className="gap-2" disabled={!selectedBatch || !acceptedRows.length} onClick={() => void approveBatch()} type="button">
                <RiCheckboxCircleLine className="size-4" />
                Approve accepted rows
              </Button>
              <Button
                className="gap-2"
                disabled={!rejectedRows.length}
                onClick={() => {
                  const csv = exportRejectedRows(visibleRows);
                  navigator.clipboard?.writeText(csv);
                  setSyncStatus("Rejected rows copied as CSV.");
                }}
                type="button"
                variant="outline"
              >
                <RiDownload2Line className="size-4" />
                Export rejected rows
              </Button>
            </div>
          </div>

          <div className="grid gap-4">
            <div>
              <h3 className="font-semibold">Row Review</h3>
              <p className="text-sm text-muted-foreground">Rejected rows stay out of final finance reports until fixed.</p>
            </div>
            <div className="grid gap-3 md:hidden">
              {visibleRows.map((row) => {
                const data = row.normalizedData ?? row.rawData;
                return (
                  <div className="rounded-2xl border bg-background p-4" key={`mobile-${row.id}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-medium">Row {row.rowNumber}</div>
                        <p className="text-xs text-muted-foreground">{String(data.outlet ?? "Unknown outlet")} - {String(data.date ?? "No date")}</p>
                      </div>
                      <Badge>{row.status}</Badge>
                    </div>
                    <div className="mt-3 grid gap-2 text-sm">
                      <div className="flex justify-between gap-3">
                        <span className="text-muted-foreground">Total</span>
                        <span className="font-medium">RM {Number(data.totalSales ?? 0).toLocaleString("en-MY")}</span>
                      </div>
                      {row.errors.map((error) => (
                        <p className="text-xs text-amber-700" key={error}>{error}</p>
                      ))}
                    </div>
                    <Button className="mt-4 gap-2" onClick={() => startFix(row)} size="sm" type="button" variant="outline">
                      <RiEditLine className="size-4" />
                      Fix row
                    </Button>
                  </div>
                );
              })}
            </div>
            <div className="hidden rounded-2xl border bg-background md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Row</TableHead>
                    <TableHead>Date / Outlet</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Errors</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleRows.map((row) => {
                    const data = row.normalizedData ?? row.rawData;
                    return (
                      <TableRow key={row.id}>
                        <TableCell>{row.rowNumber}</TableCell>
                        <TableCell className="whitespace-normal">
                          <div className="font-medium">{String(data.date ?? "No date")}</div>
                          <p className="text-xs text-muted-foreground">{String(data.outlet ?? "Unknown outlet")}</p>
                        </TableCell>
                        <TableCell>RM {Number(data.totalSales ?? 0).toLocaleString("en-MY")}</TableCell>
                        <TableCell><Badge>{row.status}</Badge></TableCell>
                        <TableCell className="max-w-72 whitespace-normal text-xs text-amber-700">{row.errors.join("; ") || "Ready"}</TableCell>
                        <TableCell>
                          <div className="flex justify-end">
                            <Button onClick={() => startFix(row)} size="sm" type="button" variant="outline">
                              <RiEditLine className="size-4" />
                              Fix
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        </section>

        <FormDialog
          badge="Row review"
          closeLabel="Close row fix form"
          description="Save revalidates totals and outlet mapping immediately."
          onClose={() => setEditingRowId(null)}
          open={Boolean(editingRowId)}
          title="Fix selected row"
          widthClassName="max-w-3xl"
        >
          <section className="grid gap-3 rounded-2xl border bg-muted/30 p-4 md:grid-cols-4">
            {([
              ["date", "Date"],
              ["outlet", "Outlet"],
              ["cash", "Cash"],
              ["card", "Card"],
              ["tng", "TNG"],
              ["duitnow", "DuitNow"],
              ["other", "Other"],
              ["totalSales", "Total sales"]
            ] as const).map(([field, label]) => (
              <label className="grid gap-1.5 text-sm font-medium" key={field}>
                <span>{label}</span>
                <Input
                  onChange={(event) => setRowDraft((current) => ({ ...current, [field]: event.target.value }))}
                  value={rowDraft[field]}
                />
              </label>
            ))}
            <div className="flex gap-2 md:col-span-4">
              <Button className="gap-2" onClick={() => void saveRowFix()} type="button">
                <RiSave3Line className="size-4" />
                Save row fix
              </Button>
              <Button onClick={() => setEditingRowId(null)} type="button" variant="outline">Cancel</Button>
            </div>
          </section>
        </FormDialog>

        <section className="grid gap-4 rounded-2xl border bg-background p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-semibold">Field Mapping Editor</h3>
              <p className="text-sm text-muted-foreground">Save reusable source-to-target mappings for future imports.</p>
            </div>
            <Button className="gap-2" onClick={openMappingForm} type="button">
              <RiSave3Line className="size-4" />
              Add mapping
            </Button>
          </div>
          <FormDialog
            badge="Field mapping"
            closeLabel="Close mapping form"
            description="Save reusable source-to-target mappings for future imports."
            onClose={closeMappingForm}
            open={mappingFormOpen}
            title="Add Mapping Template"
            widthClassName="max-w-3xl"
          >
            <section className="grid gap-3 rounded-2xl border bg-background p-4 md:grid-cols-[1fr_1fr_1fr_auto]">
              <Input
                aria-label="Source field"
                onChange={(event) => setNewMapping((current) => ({ ...current, sourceField: event.target.value }))}
                placeholder="Source field"
                value={newMapping.sourceField}
              />
              <Input
                aria-label="Target field"
                onChange={(event) => setNewMapping((current) => ({ ...current, targetField: event.target.value }))}
                placeholder="Target field"
                value={newMapping.targetField}
              />
              <Input
                aria-label="Mapping example"
                onChange={(event) => setNewMapping((current) => ({ ...current, example: event.target.value }))}
                placeholder="Example value"
                value={newMapping.example}
              />
              <div className="flex flex-wrap gap-2 md:col-span-4">
                <Button onClick={() => void saveMappingTemplate()} type="button">Save mapping template</Button>
                <Button onClick={closeMappingForm} type="button" variant="outline">Cancel</Button>
              </div>
            </section>
          </FormDialog>
          <div className="grid gap-2 xl:col-span-4">
            {mappings.slice(0, 6).map((mapping) => (
              <div className="grid gap-2 rounded-2xl bg-muted/50 p-3 text-sm md:grid-cols-[1fr_1fr_140px_1fr]" key={`${mapping.sourceField}-${mapping.targetField}`}>
                <span className="font-medium">{mapping.sourceField}</span>
                <span>{mapping.targetField}</span>
                <Badge className="w-fit">{mapping.status}</Badge>
                <span className="text-muted-foreground">{mapping.example}</span>
              </div>
            ))}
          </div>
        </section>

        <p className="text-xs text-muted-foreground">
          Last batch: {selectedBatch ? `${selectedBatch.batchRef} created ${formatDateTime(selectedBatch.createdAt)}` : "No batch selected"}
        </p>
      </CardContent>
    </Card>
  );
}
