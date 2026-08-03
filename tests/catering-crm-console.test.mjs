import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const cateringPageSource = () => fs.readFileSync("app/(dashboard)/catering/page.tsx", "utf8");
const jobPageSource = () => fs.readFileSync("app/(dashboard)/catering/[jobRef]/page.tsx", "utf8");
const detailSource = () => fs.readFileSync("components/onesystem/catering-job-detail-console.tsx", "utf8");
const salesConsoleSource = () => fs.readFileSync("components/onesystem/sales-pipeline-console.tsx", "utf8");
const quotationPdfSource = () => fs.readFileSync("lib/onesystem/quotation-pdf.ts", "utf8");

test("Catering page uses the editable CRM console instead of static job cards", () => {
  const source = cateringPageSource();

  assert.equal(source.includes("SalesPipelineConsole"), true);
  assert.equal(source.includes("mode=\"catering\""), true);
  assert.equal(source.includes("testId=\"catering-crm-console\""), true);
  assert.equal(source.includes("cateringJobs.map"), false);
  assert.equal(source.includes("ErpRouteConsole"), false);
});

test("Catering job detail route uses editable job console for any job ref", () => {
  const source = jobPageSource();

  assert.equal(source.includes("CateringJobDetailConsole"), true);
  assert.equal(source.includes("notFound"), false);
  assert.equal(source.includes("cateringJobs.find"), false);
  assert.equal(source.includes("ErpRouteConsole"), false);
});

test("Catering job detail console supports job editing, milestones, delivery and invoice actions", () => {
  const source = detailSource();

  for (const token of [
    "catering-job-detail-console",
    "Client",
    "Event date",
    "Pipeline status",
    "Save job",
    "Mark deposit",
    "Issue invoice",
    "Mark delivered",
    "Mark balance",
    "Cancel job",
    "Payment milestones",
    "Execution checklist",
    "md:hidden",
    "md:block"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Catering job detail console links local pipeline state, Supabase and Command Center", () => {
  const source = detailSource();

  for (const token of [
    "loadLocalSales",
    "saveLocalSales",
    "publishSalesRouteSummaries",
    ".from(\"catering_jobs\")",
    ".from(\"payment_milestones\")",
    ".from(\"quotations\")",
    ".from(\"delivery_tasks\")",
    ".from(\"invoices\")",
    ".delete()",
    ".eq(\"catering_job_id\", remoteJob.id)",
    "upsertSupabaseErpRecord",
    "logSupabaseErpRecordAction"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Sales pipeline console exposes the shared state used by Catering CRM", () => {
  const source = salesConsoleSource();

  for (const token of [
    "export const SALES_STORAGE_KEY",
    "export function loadLocalSales",
    "export function saveLocalSales",
    "export function publishSalesRouteSummaries",
    ".delete()",
	  "existingRemoteJob",
	  "CRM person",
	  "Create job + quotation",
	  "quotationStatusOptions",
	  "Select a person from People CRM before creating a catering job.",
	  ".eq(\"catering_job_id\", remoteJob.id)",
    "syncSalesRouteSummaries",
    "sales_job_deleted",
    "Catering CRM Console"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Catering CRM owns simple Event Sales tracking", () => {
  const source = salesConsoleSource();

  for (const token of [
    "Event Sales",
    "Event Sales Total",
    "Event sales date",
    "Event sales amount",
    "Customer source",
    "Save event",
    "deleteEventSale",
    "loadLocalEventSales",
    "saveLocalEventSales",
    "atlantisEventShare",
    "atlasEventShare",
    "Atlas source: 50% Atlas / 50% Atlantis",
    "Atlantis source: 100% Atlantis",
    "No Event Sales saved for this date yet."
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }
});

test("Catering quotation references can generate downloadable PDFs", () => {
  const source = salesConsoleSource();
  const pdfSource = quotationPdfSource();

  for (const token of [
    "downloadQuotationPdf",
    "downloadJobQuotation",
    "Download quotation PDF",
    "Quote PDF",
    "Quotation PDF downloaded"
  ]) {
    assert.equal(source.includes(token), true, `${token} should be present`);
  }

  for (const token of [
    "createQuotationPdfBlob",
    "application/pdf",
    "%PDF-1.4",
    "Catering Quotation",
    "anchor.download"
  ]) {
    assert.equal(pdfSource.includes(token), true, `${token} should be present`);
  }
});

test("Catering payment actions continue when optional company allocation tables are missing", () => {
  const source = salesConsoleSource();

  assert.equal(source.includes("level: \"warning\""), true);
  assert.equal(source.includes("Company split not synced. Apply supabase/schema.sql"), true);
  assert.equal(source.includes("if (allocationResult?.level === \"error\")"), true);
  assert.equal(source.includes("const allocationWarning = allocationResult?.level === \"warning\""), true);
});
