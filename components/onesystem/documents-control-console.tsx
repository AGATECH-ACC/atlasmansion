"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RiDeleteBinLine,
  RiFileList3Line,
  RiUploadCloud2Line
} from "@remixicon/react";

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
import { documents } from "@/data/onesystem";
import {
  type EditableErpRecord,
  getSupabaseSession,
  loadLocalErpRecords,
  logSupabaseErpRecordAction,
  saveLocalErpRecords,
  upsertSupabaseErpRecord
} from "@/lib/onesystem/erp-record-store";
import { confirmDestructiveAction } from "@/lib/onesystem/delete-confirmation";
import { createBrowserSupabaseClient, hasBrowserSupabaseEnv } from "@/lib/supabase/browser";

type DocumentRow = {
  id: string;
  fileName: string;
  fileType: string;
  ownerTable: string;
  ownerRecordKey: string;
  storagePath: string;
  status: string;
  uploadedAt: string;
};

type DocumentDraft = {
  fileName: string;
  fileType: string;
  ownerTable: string;
  ownerRecordKey: string;
  status: string;
};

const DOCUMENT_STORAGE_KEY = "atlas-maison-document-records";
const DOCUMENT_BUCKET = "erp-documents";

const seedDocumentRows: DocumentRow[] = documents.map((document, index) => ({
  id: `doc-seed-${index + 1}`,
  fileName: document.name,
  fileType: document.type,
  ownerTable: document.owner.toLowerCase(),
  ownerRecordKey: document.name.split(" ")[0] || document.name,
  storagePath: `seed/${document.name}`,
  status: document.status,
  uploadedAt: "2026-06-14T00:00:00.000Z"
}));

const emptyDraft: DocumentDraft = {
  fileName: "",
  fileType: "Receipt",
  ownerTable: "expenses",
  ownerRecordKey: "",
  status: "Uploaded"
};

function makeDocumentId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `doc-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `doc-${Date.now().toString(36)}`;
}

function slug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "document";
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function loadLocalDocuments() {
  if (typeof window === "undefined") {
    return seedDocumentRows;
  }

  const raw = window.localStorage.getItem(DOCUMENT_STORAGE_KEY);

  if (!raw) {
    return seedDocumentRows;
  }

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as DocumentRow[] : seedDocumentRows;
  } catch {
    return seedDocumentRows;
  }
}

function saveLocalDocuments(rows: DocumentRow[]) {
  window.localStorage.setItem(DOCUMENT_STORAGE_KEY, JSON.stringify(rows));
}

function documentSummaryRecord(rows: DocumentRow[]): EditableErpRecord {
  const latest = rows[0];
  const missingOwner = rows.filter((row) => !row.ownerRecordKey).length;

  return {
    id: "DOC-CONTROL",
    title: latest?.fileName ?? "Document register",
    subtitle: `${rows.length} files, ${missingOwner} missing owner links`,
    status: missingOwner ? "Review" : "Active",
    owner: "Manager",
    nextAction: missingOwner ? "Attach owner record" : "Maintain document register",
    editableBy: "Manager",
    lockState: "Storage path retained",
    amount: `${rows.length} files`,
    updatedAt: new Date().toISOString(),
    source: "admin"
  };
}

export function DocumentsControlConsole() {
  const [rows, setRows] = useState<DocumentRow[]>(seedDocumentRows);
  const [draft, setDraft] = useState<DocumentDraft>(emptyDraft);
  const [formOpen, setFormOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [syncStatus, setSyncStatus] = useState(hasBrowserSupabaseEnv() ? "Supabase Storage ready" : "Local documents active");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let active = true;
    const localRows = loadLocalDocuments();
    setRows(localRows);

    async function loadRemoteDocuments() {
      const supabase = createBrowserSupabaseClient();

      if (!supabase) return;

      const session = await getSupabaseSession(supabase);

      if (!session) {
        setSyncStatus("Local documents active. Sign in for Supabase Storage.");
        return;
      }

      const { data, error } = await supabase
        .from("attachments")
        .select("*")
        .order("created_at", { ascending: false });

      if (!active) return;

      if (error) {
        setSyncStatus("Local documents active. Apply attachments schema/RLS.");
        return;
      }

      if (data?.length) {
        const remoteRows = data.map((attachment) => ({
          id: attachment.id,
          fileName: attachment.file_name,
          fileType: attachment.file_type ?? "Document",
          ownerTable: attachment.owner_table,
          ownerRecordKey: attachment.owner_record_key || attachment.owner_id || "",
          storagePath: attachment.storage_path,
          status: attachment.status,
          uploadedAt: attachment.created_at
        }));
        setRows(remoteRows);
        saveLocalDocuments(remoteRows);
        publishDocuments(remoteRows);
        setSyncStatus("Documents loaded from Supabase");
      }
    }

    void loadRemoteDocuments();

    return () => {
      active = false;
    };
  }, []);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();

    if (!needle) return rows;

    return rows.filter((row) =>
      [row.fileName, row.fileType, row.ownerTable, row.ownerRecordKey, row.status]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [query, rows]);

  function publishDocuments(nextRows: DocumentRow[]) {
    const records = loadLocalErpRecords("/documents", []);
    const record = documentSummaryRecord(nextRows);
    const merged = [record, ...records.filter((item) => item.id !== record.id)];
    saveLocalErpRecords("/documents", merged);
    return record;
  }

  function updateDraft(field: keyof DocumentDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  async function uploadDocument() {
    const id = makeDocumentId();
    const fileName = draft.fileName.trim() || selectedFile?.name || "Untitled document";
    const now = new Date().toISOString();
    const objectPath = `${new Date().toISOString().slice(0, 10)}/${id}-${slug(fileName)}`;
    let storagePath = `${DOCUMENT_BUCKET}/${objectPath}`;
    let uploadedBySupabase = false;

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (supabase && session && selectedFile) {
      const { error: uploadError } = await supabase.storage
        .from(DOCUMENT_BUCKET)
        .upload(objectPath, selectedFile, {
          contentType: selectedFile.type || "application/octet-stream"
        });

      if (uploadError) {
        setSyncStatus("Saved locally. Supabase Storage upload needs bucket/policy.");
      } else {
        storagePath = `${DOCUMENT_BUCKET}/${objectPath}`;
        uploadedBySupabase = true;
      }
    }

    const nextRow: DocumentRow = {
      id,
      fileName,
      fileType: draft.fileType,
      ownerTable: draft.ownerTable,
      ownerRecordKey: draft.ownerRecordKey,
      storagePath,
      status: draft.status,
      uploadedAt: now
    };
    const nextRows = [nextRow, ...rows];

    setRows(nextRows);
    saveLocalDocuments(nextRows);
    const record = publishDocuments(nextRows);
    setDraft(emptyDraft);
    setSelectedFile(null);
    setFileInputKey((current) => current + 1);
    setFormOpen(false);

    if (!supabase || !session) {
      setSyncStatus("Document saved locally. Sign in for Supabase upload.");
      return;
    }

    const { data: insertedAttachment, error: insertError } = await supabase.from("attachments").insert({
      owner_table: draft.ownerTable,
      owner_id: isUuid(draft.ownerRecordKey) ? draft.ownerRecordKey : null,
      owner_record_key: draft.ownerRecordKey,
      file_name: fileName,
      storage_path: storagePath,
      public_url: null,
      file_type: draft.fileType,
      status: draft.status
    }).select().single();

    if (insertedAttachment) {
      const syncedRows = nextRows.map((row) =>
        row.id === id
          ? {
              ...row,
              id: insertedAttachment.id,
              uploadedAt: insertedAttachment.created_at
            }
          : row
      );
      setRows(syncedRows);
      saveLocalDocuments(syncedRows);
      publishDocuments(syncedRows);
    }

    if (!insertError) {
      const erpResult = await upsertSupabaseErpRecord(supabase, "/documents", record, [
        "attachments",
        "storage.objects",
        draft.ownerTable
      ]);

      if (erpResult.ok) {
        await logSupabaseErpRecordAction(supabase, "/documents", "document_uploaded", record, [
          "attachments",
          "storage.objects",
          draft.ownerTable
        ]);
      }
    }

    if (insertError) {
      setSyncStatus("Document saved locally. Supabase attachment write pending.");
      return;
    }

    setSyncStatus(uploadedBySupabase ? "Document uploaded to Supabase Storage" : "Attachment saved to Supabase");
  }

  function openUploadDocument() {
    setDraft(emptyDraft);
    setSelectedFile(null);
    setFileInputKey((current) => current + 1);
    setFormOpen(true);
  }

  function closeUploadDocument() {
    setFormOpen(false);
    setDraft(emptyDraft);
    setSelectedFile(null);
    setFileInputKey((current) => current + 1);
  }

  async function deleteDocument(row: DocumentRow) {
    if (!(await confirmDestructiveAction({ itemName: `document ${row.fileName}` }))) return;

    const nextRows = rows.filter((item) => item.id !== row.id);
    setRows(nextRows);
    saveLocalDocuments(nextRows);
    publishDocuments(nextRows);

    const supabase = createBrowserSupabaseClient();
    const session = supabase ? await getSupabaseSession(supabase) : null;

    if (!supabase || !session || row.id.startsWith("doc-seed") || !isUuid(row.id)) {
      setSyncStatus("Document removed locally.");
      return;
    }

    const { error: attachmentDeleteError } = await supabase.from("attachments").delete().eq("id", row.id);

    if (attachmentDeleteError) {
      setSyncStatus(`Document removed locally. Supabase attachment delete pending: ${attachmentDeleteError.message}`);
      return;
    }

    if (row.storagePath.startsWith(`${DOCUMENT_BUCKET}/`)) {
      await supabase.storage.from(DOCUMENT_BUCKET).remove([row.storagePath.replace(`${DOCUMENT_BUCKET}/`, "")]);
    }

    const record = documentSummaryRecord(nextRows);
    const erpResult = await upsertSupabaseErpRecord(supabase, "/documents", record, [
      "attachments",
      "storage.objects",
      row.ownerTable
    ]);

    if (erpResult.ok) {
      await logSupabaseErpRecordAction(supabase, "/documents", "document_deleted", record, [
        "attachments",
        "storage.objects",
        row.ownerTable
      ]);
    }

    setSyncStatus("Document deleted from Supabase");
  }

  return (
    <Card className="rounded-[1.75rem]" data-testid="documents-control-console">
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle>Document Control Console</CardTitle>
            <CardDescription>
              Upload files, attach owner records, track storage paths and keep the command center document register current.
            </CardDescription>
          </div>
          <Badge className="w-fit" variant="secondary">{syncStatus}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <FormDialog
          badge="Upload document"
          closeLabel="Close document form"
          description="Upload a real file, attach it to an owner record and keep the document register current."
          onClose={closeUploadDocument}
          open={formOpen}
          title="Upload Document"
        >
          <section className="grid gap-3 rounded-2xl border bg-background p-4 md:grid-cols-2 xl:grid-cols-5">
            <Input
              aria-label="Document file name"
              onChange={(event) => updateDraft("fileName", event.target.value)}
              placeholder="File name"
              value={draft.fileName}
            />
            <select
              aria-label="Document type"
              className="h-9 rounded-4xl border border-input bg-background px-3 text-sm"
              onChange={(event) => updateDraft("fileType", event.target.value)}
              value={draft.fileType}
            >
              <option>Receipt</option>
              <option>Quotation</option>
              <option>Invoice</option>
              <option>Supplier Bill</option>
              <option>Delivery Proof</option>
              <option>Import File</option>
            </select>
            <Input
              aria-label="Owner table"
              onChange={(event) => updateDraft("ownerTable", event.target.value)}
              placeholder="Owner table"
              value={draft.ownerTable}
            />
            <Input
              aria-label="Owner record key"
              onChange={(event) => updateDraft("ownerRecordKey", event.target.value)}
              placeholder="Owner record key"
              value={draft.ownerRecordKey}
            />
            <select
              aria-label="Document status"
              className="h-9 rounded-4xl border border-input bg-background px-3 text-sm"
              onChange={(event) => updateDraft("status", event.target.value)}
              value={draft.status}
            >
              <option>Uploaded</option>
              <option>Approval needed</option>
              <option>Filed</option>
              <option>Locked</option>
            </select>
            <label className="grid gap-1.5 text-sm font-medium md:col-span-2 xl:col-span-4">
              <span>Real file</span>
              <Input
                aria-label="Upload real file"
                key={fileInputKey}
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  setSelectedFile(file);
                  if (file && !draft.fileName) {
                    updateDraft("fileName", file.name);
                  }
                }}
                type="file"
              />
            </label>
            <div className="flex flex-wrap gap-2 self-end xl:col-span-5">
              <Button className="gap-2" onClick={() => void uploadDocument()} type="button">
                <RiUploadCloud2Line className="size-4" />
                Save document
              </Button>
              <Button onClick={closeUploadDocument} type="button" variant="outline">Cancel</Button>
            </div>
          </section>
        </FormDialog>

        <section className="grid gap-4 md:grid-cols-4">
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Files</p>
            <p className="text-2xl font-semibold">{rows.length}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Owner Links</p>
            <p className="text-2xl font-semibold">{rows.filter((row) => row.ownerRecordKey).length}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Need Review</p>
            <p className="text-2xl font-semibold">{rows.filter((row) => row.status.toLowerCase().includes("approval")).length}</p>
          </div>
          <div className="rounded-2xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">Storage Bucket</p>
            <p className="text-lg font-semibold">{DOCUMENT_BUCKET}</p>
          </div>
        </section>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold">Document Register</h3>
            <p className="text-sm text-muted-foreground">Every row has an owner table, owner record key and storage path.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button className="gap-2" onClick={openUploadDocument} type="button">
              <RiUploadCloud2Line className="size-4" />
              Upload document
            </Button>
            <Input
              aria-label="Search documents"
              className="h-9 sm:w-72"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search documents"
              value={query}
            />
          </div>
        </div>

        <div className="grid gap-3 md:hidden">
          {filteredRows.map((row) => (
            <div className="rounded-2xl border bg-background p-4" key={`mobile-${row.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium">{row.fileName}</div>
                  <p className="mt-1 text-xs text-muted-foreground">{row.storagePath}</p>
                </div>
                <Badge>{row.status}</Badge>
              </div>
              <div className="mt-3 grid gap-2 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Type</span>
                  <span className="font-medium">{row.fileType}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Owner</span>
                  <span className="text-right font-medium">{row.ownerTable}:{row.ownerRecordKey || "missing"}</span>
                </div>
              </div>
              <Button className="mt-4 gap-2 text-destructive" onClick={() => void deleteDocument(row)} size="sm" type="button" variant="outline">
                <RiDeleteBinLine className="size-4" />
                Delete
              </Button>
            </div>
          ))}
        </div>

        <div className="hidden rounded-2xl border bg-background md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Storage Path</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="min-w-56 whitespace-normal">
                    <div className="flex items-center gap-2 font-medium">
                      <RiFileList3Line className="size-4" />
                      {row.fileName}
                    </div>
                    <p className="text-xs text-muted-foreground">{new Date(row.uploadedAt).toLocaleString()}</p>
                  </TableCell>
                  <TableCell>{row.fileType}</TableCell>
                  <TableCell className="min-w-44 whitespace-normal">
                    <div>{row.ownerTable}</div>
                    <p className="text-xs text-muted-foreground">{row.ownerRecordKey || "Missing owner key"}</p>
                  </TableCell>
                  <TableCell><Badge>{row.status}</Badge></TableCell>
                  <TableCell className="max-w-72 truncate font-mono text-xs">{row.storagePath}</TableCell>
                  <TableCell>
                    <div className="flex justify-end">
                      <Button className="text-destructive" onClick={() => void deleteDocument(row)} size="sm" type="button" variant="outline">
                        <RiDeleteBinLine className="size-4" />
                      </Button>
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
