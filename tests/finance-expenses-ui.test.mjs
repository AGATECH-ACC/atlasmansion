import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("finance expenses list uses business-facing copy and no seed reset controls", () => {
  const source = fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");

  assert.equal(source.includes("<CardTitle>Expenses list</CardTitle>"), false);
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
  assert.equal(source.includes("if (expenseError || !expenseRows?.length)"), false);
  assert.equal(source.includes("Live Supabase: ${remoteExpenses.length} expense"), false);
  assert.equal(source.includes('setExpenseSyncStatus("");'), true);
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
  assert.equal(source.includes("Open receipt"), true);
  assert.equal(source.includes("getPublicUrl(objectPath)"), false);
  assert.equal(schemaSource.includes("('expense-receipts', 'expense-receipts', false"), true);
  assert.equal(schemaSource.includes("expense_receipts_authenticated_read"), true);
  assert.equal(schemaSource.includes("expense_receipts_authenticated_insert"), true);
  assert.equal(schemaSource.includes("expense_receipts_authenticated_update"), true);
  assert.equal(schemaSource.includes("expense_receipts_authenticated_delete"), true);
});

test("finance expenses tracks paid and unpaid separately from P&L approval", () => {
  const source = fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");
  const ledgerSource = fs.readFileSync("lib/phase1/finance-ledger.ts", "utf8");
  const schemaSource = fs.readFileSync("supabase/schema.sql", "utf8");
  const databaseTypes = fs.readFileSync("lib/db/types.ts", "utf8");

  assert.equal(schemaSource.includes("paid_at timestamptz"), true);
  assert.equal(databaseTypes.includes("paid_at: string | null;"), true);
  assert.equal(ledgerSource.includes("paid: boolean;"), true);
  assert.equal(ledgerSource.includes("paidAt?: string;"), true);
  assert.equal(source.includes("paid_at: paidAt"), true);
  assert.equal(source.includes("togglePayment"), true);
  assert.equal(source.includes("expense_marked_paid"), true);
  assert.equal(source.includes("expense_marked_unpaid"), true);
  assert.equal(source.includes("<TableHead>Payment</TableHead>"), true);
  assert.equal(source.includes('{expense.paid ? "Paid" : "Unpaid"}'), true);
  assert.equal(source.includes('label="Paid"'), true);
});

test("finance expenses filters the table by its visible columns and uses a date picker", () => {
  const source = fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");

  assert.equal(source.includes('import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";'), false);
  assert.equal(source.includes("<Tabs"), false);
  assert.equal(source.includes('data-testid="expense-table-filters"'), true);
  assert.equal(source.includes("expenseMonthKey"), true);
  assert.equal(source.includes("monthTabLabel"), true);
  assert.equal(source.includes('const [activeMonth, setActiveMonth] = useState("all");'), true);
  assert.equal(source.includes('const [companyFilter, setCompanyFilter] = useState("all");'), true);
  assert.equal(source.includes('const [supplierFilter, setSupplierFilter] = useState("all");'), true);
  assert.equal(source.includes('const [receiptFilter, setReceiptFilter] = useState("all");'), true);
  assert.equal(source.includes('const [approvalFilter, setApprovalFilter] = useState("all");'), true);
  assert.equal(source.includes('const [paymentFilter, setPaymentFilter] = useState("all");'), true);
  assert.equal(source.includes('const [expenseSearch, setExpenseSearch] = useState("");'), true);
  assert.equal(source.includes('label="Filter expenses by month"'), true);
  assert.equal(source.includes('label="Filter expenses by company"'), true);
  assert.equal(source.includes('label="Filter expenses by supplier"'), true);
  assert.equal(source.includes('label="Filter expenses by receipt"'), true);
  assert.equal(source.includes('label="Filter expenses by P&amp;L status"'), true);
  assert.equal(source.includes('label="Filter expenses by payment"'), true);
  assert.equal(source.includes('aria-label="Search expenses"'), true);
  assert.equal(source.includes("const filteredRecords = useMemo<Phase1Records>"), false);
  assert.equal(source.includes("calculateProfitAndLoss"), false);
  assert.equal(source.includes("filteredExpenseSummary.capturedTotal"), true);
  assert.equal(source.includes("filteredExpenseSummary.receiptCoveragePercent"), true);
  assert.equal(source.includes("function moneyWithCents"), true);
  assert.equal(source.includes("minimumFractionDigits: 2"), true);
  assert.equal(source.match(/moneyWithCents\(expense\.amount\)/g)?.length, 2);
  assert.equal(source.includes("Page filter:"), false);
  assert.equal(source.includes("Expense Impact On P&L"), false);
  assert.equal(source.includes("formatMoneyInput"), true);
  assert.equal(source.includes("normalizeMoneyDraft"), true);
  assert.equal(source.includes('if (decimalIndex < 0) return formattedWhole;'), true);
  assert.equal(source.includes('return `${formattedWhole}.${decimal}`;'), true);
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
  assert.equal(source.includes("No expenses match these filters."), true);
  assert.equal(source.includes('<Input type="date"'), true);
});

test("finance expenses previews selected receipt uploads before saving", () => {
  const source = fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");

  assert.equal(source.includes('const [receiptPreviewUrl, setReceiptPreviewUrl] = useState("");'), true);
  assert.equal(source.includes("URL.createObjectURL(receiptFile)"), true);
  assert.equal(source.includes("URL.revokeObjectURL(previewUrl)"), true);
  assert.equal(source.includes('data-testid="expense-receipt-preview"'), true);
  assert.equal(source.includes("Receipt upload preview"), true);
  assert.equal(source.includes('actionLabel="View upload"'), true);
  assert.equal(source.includes('receiptPreviewUrl || receiptPreviewUrls[draft.id]'), true);
  assert.equal(source.includes('receiptFile || canViewReceipt(draft) ? "Replace receipt" : "Upload receipt"'), true);
  assert.equal(source.includes("Bucket: ${expenseReceiptBucket}"), false);
  assert.equal(source.includes("draft.receiptStoragePath || `Bucket:"), false);
});

test("finance expense rows show image thumbnails and first-page PDF previews", () => {
  const source = fs.readFileSync("components/onesystem/expense-control-console.tsx", "utf8");

  assert.equal(source.includes("function ReceiptPreview"), true);
  assert.equal(source.includes('data-testid="expense-receipt-thumbnail"'), true);
  assert.equal(source.includes('kind === "image"'), true);
  assert.equal(source.includes('kind === "pdf"'), true);
  assert.equal(source.includes("First page preview of ${fileName}"), true);
  assert.equal(source.includes("const [receiptPreviewUrls, setReceiptPreviewUrls]"), true);
  assert.equal(source.includes("const [receiptPreviewRefreshKey, setReceiptPreviewRefreshKey]"), true);
  assert.equal(source.includes("loadPrivateReceiptPreviews"), true);
  assert.equal(source.includes(".createSignedUrls(privateExpenses.map"), true);
  assert.equal(source.includes("setReceiptPreviewRefreshKey((current) => current + 1)"), true);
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
