import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);

function loadFinanceLedger() {
  const filename = path.resolve("lib/phase1/finance-ledger.ts");
  const source = fs.readFileSync(filename, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true
    }
  }).outputText;
  const module = { exports: {} };
  const context = vm.createContext({
    exports: module.exports,
    module,
    require,
    console
  });

  vm.runInContext(transpiled, context, { filename });
  return module.exports;
}

test("FeedMe CSV rows are parsed and rejected before import when totals, outlets, or duplicates are wrong", () => {
  const { parseFeedMeCsv, validateFeedMeRows } = loadFinanceLedger();
  const csv = [
    "date,outlet,cash,card,tng,duitnow,other,totalSales,transactions,averageSpend,topProducts",
    "2026-06-10,Atlantis,100,50,25,25,0,200,10,20,Croissant | Latte",
    "2026-06-10,Main Outlet,50,20,10,0,0,100,5,20,Canele",
    "2026-06-10,Atlantis,20,20,0,0,0,40,2,20,Flat White",
    "2026/06/10,Ghost Outlet,20,20,0,0,0,40,2,20,Unknown"
  ].join("\n");

  const rows = parseFeedMeCsv(csv);
  const review = validateFeedMeRows(rows, { outlets: ["Main Outlet", "Atlantis"] });

  assert.equal(rows.length, 4);
  assert.equal(review.acceptedRows.length, 1);
  assert.equal(review.rejectedRows.length, 3);
  assert.deepEqual(Array.from(review.acceptedRows[0].topProducts), ["Croissant", "Latte"]);
  assert.ok(review.rejectedRows[0].errors.includes("Payment method total does not match total sales."));
  assert.ok(review.rejectedRows[1].errors.includes("Duplicate FeedMe close for outlet/date."));
  assert.ok(review.rejectedRows[2].errors.includes("Use YYYY-MM-DD."));
  assert.ok(review.rejectedRows[2].errors.includes("Unknown outlet. Map this row before approval."));
});

test("FeedMe sales can be created, updated, deleted, and then exported as report CSV", () => {
  const {
    createFeedMeSale,
    deleteFeedMeSale,
    generateFeedMeReportCsv,
    seedPhase1Records,
    updateFeedMeSale
  } = loadFinanceLedger();

  const seeded = seedPhase1Records();
  const withCreated = createFeedMeSale(seeded.feedmeSales, {
    date: "2026-06-14",
    outlet: "Atlantis",
    cash: 300,
    card: 250,
    tng: 100,
    duitnow: 50,
    other: 0,
    totalSales: 700,
    transactions: 28,
    averageSpend: 25,
    topProducts: ["Croissant", "Americano"]
  });
  const created = withCreated.at(-1);

  assert.equal(created.outlet, "Atlantis");
  assert.match(created.id, /^feedme-/);

  const withUpdated = updateFeedMeSale(withCreated, created.id, {
    totalSales: 720,
    cash: 320
  });
  const updated = withUpdated.find((row) => row.id === created.id);

  assert.equal(updated.totalSales, 720);
  assert.equal(updated.cash, 320);

  const withDeleted = deleteFeedMeSale(withUpdated, created.id);
  assert.equal(withDeleted.some((row) => row.id === created.id), false);

  const report = generateFeedMeReportCsv(withUpdated);
  assert.ok(report.startsWith("date,outlet,totalSales,transactions,averageSpend,cash,card,tng,duitnow,other,topProducts"));
  assert.ok(report.includes("2026-06-14,Atlantis,720,28,25,320,250,100,50,0,Croissant | Americano"));
});

test("P&L separates FeedMe, catering, expenses, wastage loss, and outstanding AR", () => {
  const { calculateProfitAndLoss, seedPhase1Records } = loadFinanceLedger();
  const seeded = seedPhase1Records();
  const pnl = calculateProfitAndLoss(seeded);

  assert.equal(pnl.feedmeRevenue, 12685);
  assert.equal(pnl.cateringCollected, 4640);
  assert.equal(pnl.totalRevenue, 17325);
  assert.equal(pnl.expensesTotal, 6450);
  assert.equal(pnl.wastageLoss, 318);
  assert.equal(pnl.netProfit, 10557);
  assert.equal(pnl.outstandingAR, 7640);
  assert.deepEqual(JSON.parse(JSON.stringify(pnl.revenueByOutlet)), {
    Atlantis: 7705,
    "Main Outlet": 4980
  });
});

test("Phase 1 records normalize persisted admin state and backfill missing ledgers", () => {
  const { normalizePhase1Records, seedPhase1Records } = loadFinanceLedger();
  const seeded = seedPhase1Records();
  const persisted = normalizePhase1Records({
    feedmeSales: [
      {
        id: "saved-feedme",
        date: "2026-06-15",
        outlet: "Atlantis",
        cash: "100",
        card: "200",
        tng: "0",
        duitnow: "0",
        other: "0",
        totalSales: "300",
        transactions: "12",
        averageSpend: "25",
        topProducts: "Croissant | Latte"
      }
    ]
  });

  assert.equal(persisted.feedmeSales.length, 1);
  assert.equal(persisted.feedmeSales[0].totalSales, 300);
  assert.deepEqual(Array.from(persisted.feedmeSales[0].topProducts), ["Croissant", "Latte"]);
  assert.deepEqual(JSON.parse(JSON.stringify(persisted.expenses)), JSON.parse(JSON.stringify(seeded.expenses)));
  assert.deepEqual(JSON.parse(JSON.stringify(persisted.cateringJobs)), JSON.parse(JSON.stringify(seeded.cateringJobs)));
  assert.deepEqual(JSON.parse(JSON.stringify(persisted.wastageLogs)), JSON.parse(JSON.stringify(seeded.wastageLogs)));
});

test("expense P&L totals count approved expenses and leave drafts pending", () => {
  const { calculateExpenseSummary, seedPhase1Records } = loadFinanceLedger();
  const records = seedPhase1Records();
  const summary = calculateExpenseSummary(records.expenses);

  assert.equal(summary.capturedTotal, 6710);
  assert.equal(summary.approvedTotal, 6450);
  assert.equal(summary.pendingTotal, 260);
  assert.equal(summary.receiptCoveragePercent, 60);
});

test("company P&L rolls up Bakery, Cafe and combined allocation totals", () => {
  const { calculateCompanyProfitAndLoss, seedPhase1Records } = loadFinanceLedger();
  const records = seedPhase1Records();
  records.cateringJobs[0].companyAllocations = [
    { companyKey: "bakery", allocationPercent: 50 },
    { companyKey: "cafe", allocationPercent: 50 }
  ];
  records.expenses[0].companyAllocations = [
    { companyKey: "bakery", allocationPercent: 50 },
    { companyKey: "cafe", allocationPercent: 50 }
  ];

  const pnl = calculateCompanyProfitAndLoss(records);

  assert.equal(pnl.bakery.feedmeRevenue, 4980);
  assert.equal(pnl.cafe.feedmeRevenue, 7705);
  assert.equal(pnl.bakery.cateringCollected, 3740);
  assert.equal(pnl.cafe.cateringCollected, 900);
  assert.equal(pnl.bakery.expensesTotal, 5210);
  assert.equal(pnl.cafe.expensesTotal, 1240);
  assert.equal(pnl.combined.totalRevenue, pnl.bakery.totalRevenue + pnl.cafe.totalRevenue);
  assert.equal(pnl.combined.expensesTotal, pnl.bakery.expensesTotal + pnl.cafe.expensesTotal);
});

test("expenses normalize real receipt bucket references as attached receipts", () => {
  const { calculateExpenseSummary, normalizePhase1Records } = loadFinanceLedger();
  const records = normalizePhase1Records({
    expenses: [
      {
        id: "expense-with-receipt",
        date: "2026-06-14",
        category: "Ingredients",
        supplier: "Receipt Supplier",
        amount: "88",
        receiptStatus: "Missing",
        receiptFileName: "receipt.jpg",
        receiptStoragePath: "expense-receipts/2026-06-14/expense-with-receipt-receipt.jpg",
        receiptUrl: "https://example.supabase.co/storage/v1/object/public/expense-receipts/2026-06-14/expense-with-receipt-receipt.jpg",
        receiptUploadedAt: "2026-06-14T10:00:00.000Z",
        approved: true,
        notes: "Receipt-backed expense"
      }
    ]
  });

  assert.equal(records.expenses[0].receiptStatus, "Attached");
  assert.equal(records.expenses[0].receiptFileName, "receipt.jpg");
  assert.equal(records.expenses[0].receiptStoragePath, "expense-receipts/2026-06-14/expense-with-receipt-receipt.jpg");
  assert.equal(records.expenses[0].receiptUrl, "https://example.supabase.co/storage/v1/object/public/expense-receipts/2026-06-14/expense-with-receipt-receipt.jpg");
  assert.equal(records.expenses[0].receiptUploadedAt, "2026-06-14T10:00:00.000Z");
  assert.equal(records.expenses[0].paid, false);
  assert.equal(calculateExpenseSummary(records.expenses).receiptCoveragePercent, 100);
});

test("legacy expenses default to unpaid unless they carry a paid timestamp", () => {
  const { normalizePhase1Records } = loadFinanceLedger();
  const records = normalizePhase1Records({
    expenses: [
      {
        id: "legacy-expense",
        date: "2026-06-14",
        category: "Utilities",
        supplier: "TNB",
        amount: 850,
        receiptStatus: "Missing",
        approved: true,
        notes: "Legacy expense"
      },
      {
        id: "paid-expense",
        remoteId: "4f0f86f0-657e-4ed8-9d51-cf72db4e0f9a",
        date: "2026-06-15",
        category: "Utilities",
        supplier: "TNB",
        amount: 900,
        receiptStatus: "Missing",
        approved: true,
        paidAt: "2026-06-15T09:00:00.000Z",
        notes: "Paid expense"
      }
    ]
  });

  assert.equal(records.expenses[0].paid, false);
  assert.equal(records.expenses[1].paid, true);
});
