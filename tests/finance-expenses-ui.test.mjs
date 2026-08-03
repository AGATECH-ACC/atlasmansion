import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("finance expenses list uses business-facing copy and no seed reset controls", () => {
  const source = fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");

  assert.equal(source.includes("<CardTitle>Expenses list</CardTitle>"), true);
  assert.equal(source.includes("<CardTitle>Expense CRUD</CardTitle>"), false);
  assert.equal(source.includes("Reset seed"), false);
  assert.equal(source.includes("resetPhase1Records"), false);
});

test("finance expenses syncs CRUD to concrete Supabase finance tables", () => {
  const source = fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");
  const ledgerSource = fs.readFileSync("lib/phase1/finance-ledger.ts", "utf8");

  assert.equal(source.includes('supabase.from("expenses").select("*").order("created_at"'), true);
  assert.equal(source.includes('supabase.from("suppliers").select("*")'), true);
  assert.equal(source.includes('supabase.from("attachments").select("*").eq("owner_table", "expenses")'), true);
  assert.equal(source.includes('supabase.from("suppliers")'), true);
  assert.equal(source.includes(".upsert({ name, category: expense.category, active: true }, { onConflict: \"name\" })"), true);
  assert.equal(source.includes('supabase.from("expenses").update(payload).eq("id", remoteId).select().single()'), true);
  assert.equal(source.includes('supabase.from("expenses").insert(payload).select().single()'), true);
  assert.equal(source.includes("loadCompanyDimension(supabase)"), true);
  assert.equal(source.indexOf("const companyResult = await loadCompanyDimension(supabase)") < source.indexOf("const supplierResult = await upsertRemoteSupplier(supabase, expense)"), true);
  assert.equal(source.includes("companyDimensionMissingMessage"), true);
  assert.equal(source.includes("companyDimensionPendingWarning"), true);
  assert.equal(source.includes("Company split sync is pending until the company dimension schema is deployed."), true);
  assert.equal(source.includes("if (companyResult.error && !companyResult.missing)"), true);
  assert.equal(source.includes("if (!companyResult.missing)"), true);
  assert.equal(source.includes("Apply supabase/schema.sql so atlas.companies and atlas.company_allocations exist and are exposed to the API."), true);
  assert.equal(source.includes('supabase.from("attachments").insert(fullPayload)'), true);
  assert.equal(source.includes('supabase.from("attachments").insert(fallbackPayload)'), true);
  assert.equal(source.includes("isMissingAttachmentCompatibilityColumn"), true);
  assert.equal(source.includes("isMissingCompanyDimensionError"), true);
  assert.equal(source.includes('supabase.from("expenses").delete().eq("id", remoteId)'), true);
  assert.equal(source.includes('deleteSupabaseErpRecord(supabase, expense.id)'), true);
  assert.equal(source.includes('EXPENSE_SOURCE_SYSTEM = "finance_expenses_console"'), true);
  assert.equal(ledgerSource.includes("remoteId?: string;"), true);
});

test("finance expenses stores receipts in a private bucket and opens signed receipt links", () => {
  const source = fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");
  const schemaSource = fs.readFileSync("supabase/schema.sql", "utf8");

  assert.equal(source.includes('const expenseReceiptBucket = "expense-receipts";'), true);
  assert.equal(source.includes(".storage"), true);
  assert.equal(source.includes(".upload(objectPath, file"), true);
  assert.equal(source.includes(".createSignedUrl(objectPath, 60 * 10)"), true);
  assert.equal(source.includes("View receipt"), true);
  assert.equal(source.includes("getPublicUrl(objectPath)"), false);
  assert.equal(schemaSource.includes("('expense-receipts', 'expense-receipts', false"), true);
  assert.equal(schemaSource.includes("expense_receipts_authenticated_read"), true);
  assert.equal(schemaSource.includes("expense_receipts_authenticated_insert"), true);
  assert.equal(schemaSource.includes("expense_receipts_authenticated_update"), true);
  assert.equal(schemaSource.includes("expense_receipts_authenticated_delete"), true);
});

test("finance expenses filters by month tabs and uses a date picker", () => {
  const source = fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");

  assert.equal(source.includes('import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";'), true);
  assert.equal(source.includes("expenseMonthKey"), true);
  assert.equal(source.includes("monthTabLabel"), true);
  assert.equal(source.includes('const [activeMonth, setActiveMonth] = useState("all");'), true);
  assert.equal(source.includes("const filteredRecords = useMemo<Phase1Records>"), true);
  assert.equal(source.includes("records.feedmeSales.filter((sale) => expenseMonthKey(sale.date) === activeMonth)"), true);
  assert.equal(source.includes("records.cateringJobs.filter((job) => expenseMonthKey(job.eventDate) === activeMonth)"), true);
  assert.equal(source.includes("records.wastageLogs.filter((log) => expenseMonthKey(log.date) === activeMonth)"), true);
  assert.equal(source.includes("const filteredPnl = useMemo(() => calculateProfitAndLoss(filteredRecords), [filteredRecords]);"), true);
  assert.equal(source.includes("const activeFilterLabel = activeMonth === \"all\" ? \"all months\" : monthTabLabel(activeMonth);"), true);
  assert.equal(source.includes("filteredExpenseSummary.capturedTotal"), true);
  assert.equal(source.includes("filteredExpenseSummary.receiptCoveragePercent"), true);
  assert.equal(source.includes("Page filter: {activeFilterLabel}"), true);
  assert.equal(source.includes("Current filter: {activeFilterLabel}"), true);
  assert.equal(source.includes("filteredPnl.totalRevenue"), true);
  assert.equal(source.includes("formatMoneyInput"), true);
  assert.equal(source.includes("normalizeMoneyDraft"), true);
  assert.equal(source.includes('aria-label="Expense amount"'), true);
  assert.equal(source.includes('className="flex h-9 overflow-hidden rounded-4xl border border-input bg-input/30'), true);
  assert.equal(source.includes('className="flex h-full w-12 shrink-0 items-center justify-center'), true);
  assert.equal(source.includes("SupplierPicker"), true);
  assert.equal(source.includes('aria-label="Search supplier"'), true);
  assert.equal(source.includes("Select supplier ${supplier.name}"), true);
  assert.equal(source.includes("No suppliers match this search."), true);
  assert.equal(source.includes("supplierOptionsFromExpenses"), true);
  assert.equal(source.includes('href="/supplier"'), true);
  assert.equal(source.includes("Manage suppliers"), true);
  assert.equal(source.includes("filteredExpenses.map"), true);
  assert.equal(source.includes("No expenses in this month."), true);
  assert.equal(source.includes('<Input type="date"'), true);
});

test("finance expenses previews selected receipt uploads before saving", () => {
  const source = fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");

  assert.equal(source.includes('const [receiptPreviewUrl, setReceiptPreviewUrl] = useState("");'), true);
  assert.equal(source.includes("URL.createObjectURL(receiptFile)"), true);
  assert.equal(source.includes("URL.revokeObjectURL(previewUrl)"), true);
  assert.equal(source.includes('data-testid="expense-receipt-preview"'), true);
  assert.equal(source.includes("Receipt upload preview"), true);
  assert.equal(source.includes('receiptFile?.type.startsWith("image/")'), true);
  assert.equal(source.includes("<iframe"), true);
  assert.equal(source.includes("Bucket: ${expenseReceiptBucket}"), false);
  assert.equal(source.includes("draft.receiptStoragePath || `Bucket:"), false);
});

test("finance expenses labels custom company split inputs clearly", () => {
  const source = fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");

  assert.equal(source.includes("Atlas company %"), true);
  assert.equal(source.includes("Atlantis company %"), true);
  assert.equal(source.includes('aria-label="Atlas company allocation percent"'), true);
  assert.equal(source.includes('aria-label="Atlantis company allocation percent"'), true);
  assert.equal(source.includes('aria-label="Bakery allocation percent"'), false);
  assert.equal(source.includes('aria-label="Cafe allocation percent"'), false);
});

test("finance expenses exposes atlas schema and fails closed on Supabase CRUD errors", () => {
  const source = fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");
  const schemaSource = fs.readFileSync("supabase/schema.sql", "utf8");

  assert.equal(schemaSource.includes("alter role authenticator set pgrst.db_schemas = 'public, atlas';"), true);
  assert.equal(source.includes("Expense not saved. Supabase environment is required."), true);
  assert.equal(source.includes("Expense not deleted. Supabase environment is required."), true);
  assert.equal(source.includes("Expense not approved"), true);
  assert.equal(source.includes("Expense not moved to draft"), true);
  assert.equal(source.includes("Saving expense to Supabase"), true);
  assert.equal(source.includes("Deleting expense from Supabase"), true);
  assert.equal(source.includes("Approving expense in Supabase"), true);
  assert.equal(source.includes("Moving expense to draft in Supabase"), true);
  assert.equal(source.includes("Expense saved to Supabase"), true);
  assert.equal(source.includes("Expense deleted from Supabase"), true);
  assert.equal(source.includes("Expense approved in Supabase"), true);
});
