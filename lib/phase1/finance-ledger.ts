export type FeedMeSale = {
  id: string;
  date: string;
  outlet: string;
  cash: number;
  card: number;
  tng: number;
  duitnow: number;
  other: number;
  totalSales: number;
  transactions: number;
  averageSpend: number;
  topProducts: string[];
};

export type CompanyKey = "bakery" | "cafe";

export type CompanyAllocationRecord = {
  companyKey: CompanyKey;
  allocationPercent: number;
};

export type ExpenseRecord = {
  id: string;
  remoteId?: string;
  date: string;
  category: string;
  supplier: string;
  amount: number;
  receiptStatus: "Attached" | "Missing";
  receiptFileName?: string;
  receiptStoragePath?: string;
  receiptUrl?: string;
  receiptUploadedAt?: string;
  approved: boolean;
  paid: boolean;
  paidAt?: string;
  notes: string;
  companyAllocations: CompanyAllocationRecord[];
};

export type CateringRecord = {
  id: string;
  jobRef: string;
  client: string;
  source: string;
  eventDate: string;
  totalAmount: number;
  depositAmount: number;
  depositPaid: boolean;
  balanceAmount: number;
  balancePaid: boolean;
  invoiceStatus: "Draft" | "Issued" | "Paid";
  status: string;
  companyAllocations: CompanyAllocationRecord[];
};

export type WastageRecord = {
  id: string;
  date: string;
  outlet: string;
  product: string;
  quantity: number;
  unitCost: number;
  reason: string;
};

export type Phase1Records = {
  feedmeSales: FeedMeSale[];
  expenses: ExpenseRecord[];
  cateringJobs: CateringRecord[];
  wastageLogs: WastageRecord[];
};

export type FeedMeReviewRow = {
  index: number;
  status: "accepted" | "rejected";
  data: FeedMeSale;
  errors: string[];
};

type FeedMeDraft = Omit<FeedMeSale, "id"> & Partial<Pick<FeedMeSale, "id">>;

const defaultOutlets = ["Atlantis", "Main Outlet"];
const defaultCompanyAllocations: CompanyAllocationRecord[] = [{ companyKey: "bakery", allocationPercent: 100 }];

function toMoney(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function cleanCell(value: string | undefined) {
  return String(value ?? "").trim();
}

function makeId(prefix: string, rows: Array<{ id: string }>) {
  return `${prefix}-${String(rows.length + 1).padStart(3, "0")}`;
}

function normalizeSale(input: FeedMeDraft): FeedMeSale {
  return {
    id: input.id ?? "",
    date: input.date,
    outlet: input.outlet,
    cash: toMoney(input.cash),
    card: toMoney(input.card),
    tng: toMoney(input.tng),
    duitnow: toMoney(input.duitnow),
    other: toMoney(input.other),
    totalSales: toMoney(input.totalSales),
    transactions: Math.max(0, Math.round(toMoney(input.transactions))),
    averageSpend: toMoney(input.averageSpend),
    topProducts: Array.isArray(input.topProducts)
      ? input.topProducts.map(String).map((item) => item.trim()).filter(Boolean)
      : []
  };
}

function parseTopProducts(value: unknown) {
  if (Array.isArray(value)) {
    return value.map(String).map((item) => item.trim()).filter(Boolean);
  }

  return String(value ?? "").split("|").map((item) => item.trim()).filter(Boolean);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizePercent(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 0;
}

function normalizeCompanyAllocations(input: unknown, fallback = defaultCompanyAllocations): CompanyAllocationRecord[] {
  if (!Array.isArray(input)) return fallback;

  const allocations = input
    .map((allocation) => {
      const row = isRecord(allocation) ? allocation : {};
      const companyKey = row.companyKey === "cafe" ? "cafe" : row.companyKey === "bakery" ? "bakery" : null;
      const allocationPercent = normalizePercent(row.allocationPercent);

      return companyKey && allocationPercent > 0 ? { companyKey, allocationPercent } : null;
    })
    .filter((allocation): allocation is CompanyAllocationRecord => Boolean(allocation));
  const total = allocations.reduce((sum, allocation) => sum + allocation.allocationPercent, 0);

  return Math.abs(total - 100) <= 0.01 ? allocations : fallback;
}

function companyForOutlet(outlet: string): CompanyKey {
  return outlet.toLowerCase().includes("main") ? "bakery" : "cafe";
}

function normalizeExpense(input: unknown, fallback: ExpenseRecord): ExpenseRecord {
  const row = isRecord(input) ? input : {};
  const remoteId = typeof row.remoteId === "string" && row.remoteId.trim() ? row.remoteId.trim() : fallback.remoteId;
  const receiptFileName = String(row.receiptFileName ?? fallback.receiptFileName ?? "").trim();
  const receiptStoragePath = String(row.receiptStoragePath ?? fallback.receiptStoragePath ?? "").trim();
  const receiptUrl = String(row.receiptUrl ?? fallback.receiptUrl ?? "").trim();
  const receiptUploadedAt = String(row.receiptUploadedAt ?? fallback.receiptUploadedAt ?? "").trim();
  const paidAt = remoteId ? String(row.paidAt ?? "").trim() : "";
  const hasReceiptReference = Boolean(receiptFileName || receiptStoragePath || receiptUrl);
  const storedReceiptStatus = row.receiptStatus === "Attached" || row.receiptStatus === "Missing"
    ? row.receiptStatus
    : fallback.receiptStatus;

  return {
    id: String(row.id ?? fallback.id),
    remoteId,
    date: String(row.date ?? fallback.date),
    category: String(row.category ?? fallback.category),
    supplier: String(row.supplier ?? fallback.supplier),
    amount: toMoney(row.amount ?? fallback.amount),
    receiptStatus: hasReceiptReference ? "Attached" : storedReceiptStatus,
    receiptFileName: receiptFileName || undefined,
    receiptStoragePath: receiptStoragePath || undefined,
    receiptUrl: receiptUrl || undefined,
    receiptUploadedAt: receiptUploadedAt || undefined,
    approved: typeof row.approved === "boolean" ? row.approved : fallback.approved,
    paid: Boolean(paidAt),
    paidAt: paidAt || undefined,
    notes: String(row.notes ?? fallback.notes),
    companyAllocations: normalizeCompanyAllocations(row.companyAllocations, fallback.companyAllocations ?? defaultCompanyAllocations)
  };
}

function normalizeCatering(input: unknown, fallback: CateringRecord): CateringRecord {
  const row = isRecord(input) ? input : {};
  const invoiceStatus = ["Draft", "Issued", "Paid"].includes(String(row.invoiceStatus))
    ? String(row.invoiceStatus) as CateringRecord["invoiceStatus"]
    : fallback.invoiceStatus;

  return {
    id: String(row.id ?? fallback.id),
    jobRef: String(row.jobRef ?? fallback.jobRef),
    client: String(row.client ?? fallback.client),
    source: String(row.source ?? fallback.source),
    eventDate: String(row.eventDate ?? fallback.eventDate),
    totalAmount: toMoney(row.totalAmount ?? fallback.totalAmount),
    depositAmount: toMoney(row.depositAmount ?? fallback.depositAmount),
    depositPaid: typeof row.depositPaid === "boolean" ? row.depositPaid : fallback.depositPaid,
    balanceAmount: toMoney(row.balanceAmount ?? fallback.balanceAmount),
    balancePaid: typeof row.balancePaid === "boolean" ? row.balancePaid : fallback.balancePaid,
    invoiceStatus,
    status: String(row.status ?? fallback.status),
    companyAllocations: normalizeCompanyAllocations(row.companyAllocations, fallback.companyAllocations ?? defaultCompanyAllocations)
  };
}

function normalizeWastage(input: unknown, fallback: WastageRecord): WastageRecord {
  const row = isRecord(input) ? input : {};

  return {
    id: String(row.id ?? fallback.id),
    date: String(row.date ?? fallback.date),
    outlet: String(row.outlet ?? fallback.outlet),
    product: String(row.product ?? fallback.product),
    quantity: toMoney(row.quantity ?? fallback.quantity),
    unitCost: toMoney(row.unitCost ?? fallback.unitCost),
    reason: String(row.reason ?? fallback.reason)
  };
}

export function parseFeedMeCsv(csv: string): FeedMeSale[] {
  const lines = csv.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const [headerLine, ...bodyLines] = lines;

  if (!headerLine) {
    return [];
  }

  const headers = headerLine.split(",").map((header) => header.trim());

  return bodyLines.map((line, index) => {
    const cells = line.split(",");
    const record = headers.reduce<Record<string, string>>((acc, header, cellIndex) => {
      acc[header] = cleanCell(cells[cellIndex]);
      return acc;
    }, {});

    return normalizeSale({
      id: record.id || `csv-${index + 1}`,
      date: record.date,
      outlet: record.outlet,
      cash: toMoney(record.cash),
      card: toMoney(record.card),
      tng: toMoney(record.tng),
      duitnow: toMoney(record.duitnow),
      other: toMoney(record.other),
      totalSales: toMoney(record.totalSales),
      transactions: toMoney(record.transactions),
      averageSpend: toMoney(record.averageSpend),
      topProducts: parseTopProducts(record.topProducts)
    });
  });
}

export function validateFeedMeRows(
  rows: FeedMeSale[],
  options: { outlets?: string[] } = {}
) {
  const outlets = options.outlets ?? defaultOutlets;
  const firstKeyIndex = new Map<string, number>();

  rows.forEach((row, index) => {
    const key = `${row.outlet}:${row.date}`;
    if (!firstKeyIndex.has(key)) {
      firstKeyIndex.set(key, index);
    }
  });

  const reviewed = rows.map<FeedMeReviewRow>((row, index) => {
    const errors: string[] = [];
    const methodTotal = row.cash + row.card + row.tng + row.duitnow + row.other;
    const duplicateKey = `${row.outlet}:${row.date}`;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) {
      errors.push("Use YYYY-MM-DD.");
    }

    if (!outlets.includes(row.outlet)) {
      errors.push("Unknown outlet. Map this row before approval.");
    }

    if (Math.abs(methodTotal - row.totalSales) > 0.01) {
      errors.push("Payment method total does not match total sales.");
    }

    if (firstKeyIndex.get(duplicateKey) !== index) {
      errors.push("Duplicate FeedMe close for outlet/date.");
    }

    return {
      index,
      status: errors.length ? "rejected" : "accepted",
      data: row,
      errors
    };
  });

  return {
    rows: reviewed,
    acceptedRows: reviewed.filter((row) => row.status === "accepted").map((row) => row.data),
    rejectedRows: reviewed.filter((row) => row.status === "rejected")
  };
}

export function createFeedMeSale(rows: FeedMeSale[], input: FeedMeDraft) {
  return [...rows, { ...normalizeSale(input), id: input.id ?? makeId("feedme", rows) }];
}

export function updateFeedMeSale(rows: FeedMeSale[], id: string, patch: Partial<FeedMeDraft>) {
  return rows.map((row) => (row.id === id ? normalizeSale({ ...row, ...patch, id }) : row));
}

export function deleteFeedMeSale(rows: FeedMeSale[], id: string) {
  return rows.filter((row) => row.id !== id);
}

export function generateFeedMeReportCsv(rows: FeedMeSale[]) {
  const header = "date,outlet,totalSales,transactions,averageSpend,cash,card,tng,duitnow,other,topProducts";
  const body = rows.map((row) => [
    row.date,
    row.outlet,
    row.totalSales,
    row.transactions,
    row.averageSpend,
    row.cash,
    row.card,
    row.tng,
    row.duitnow,
    row.other,
    row.topProducts.join(" | ")
  ].join(","));

  return [header, ...body].join("\n");
}

export function calculateProfitAndLoss(records: Phase1Records) {
  const revenueByOutlet = records.feedmeSales.reduce<Record<string, number>>((acc, row) => {
    acc[row.outlet] = (acc[row.outlet] ?? 0) + row.totalSales;
    return acc;
  }, {});
  const feedmeRevenue = records.feedmeSales.reduce((sum, row) => sum + row.totalSales, 0);
  const cateringCollected = records.cateringJobs.reduce((sum, job) => (
    sum + (job.depositPaid ? job.depositAmount : 0) + (job.balancePaid ? job.balanceAmount : 0)
  ), 0);
  const outstandingAR = records.cateringJobs.reduce((sum, job) => (
    sum + (job.depositPaid ? 0 : job.depositAmount) + (job.balancePaid ? 0 : job.balanceAmount)
  ), 0);
  const expensesTotal = records.expenses
    .filter((expense) => expense.approved)
    .reduce((sum, expense) => sum + expense.amount, 0);
  const wastageLoss = records.wastageLogs.reduce((sum, row) => sum + row.quantity * row.unitCost, 0);
  const totalRevenue = feedmeRevenue + cateringCollected;

  return {
    revenueByOutlet,
    feedmeRevenue,
    cateringCollected,
    totalRevenue,
    expensesTotal,
    wastageLoss,
    outstandingAR,
    netProfit: totalRevenue - expensesTotal - wastageLoss
  };
}

export function calculateCompanyProfitAndLoss(records: Phase1Records) {
  const base = {
    feedmeRevenue: 0,
    cateringCollected: 0,
    totalRevenue: 0,
    expensesTotal: 0,
    outstandingAR: 0,
    netProfit: 0
  };
  const totals: Record<CompanyKey | "combined", typeof base> = {
    bakery: { ...base },
    cafe: { ...base },
    combined: { ...base }
  };

  for (const sale of records.feedmeSales) {
    const companyKey = companyForOutlet(sale.outlet);
    totals[companyKey].feedmeRevenue += sale.totalSales;
    totals.combined.feedmeRevenue += sale.totalSales;
  }

  for (const job of records.cateringJobs) {
    const collected = (job.depositPaid ? job.depositAmount : 0) + (job.balancePaid ? job.balanceAmount : 0);
    const outstanding = (job.depositPaid ? 0 : job.depositAmount) + (job.balancePaid ? 0 : job.balanceAmount);

    for (const allocation of normalizeCompanyAllocations(job.companyAllocations)) {
      const multiplier = allocation.allocationPercent / 100;
      totals[allocation.companyKey].cateringCollected += collected * multiplier;
      totals[allocation.companyKey].outstandingAR += outstanding * multiplier;
    }

    totals.combined.cateringCollected += collected;
    totals.combined.outstandingAR += outstanding;
  }

  for (const expense of records.expenses.filter((row) => row.approved)) {
    for (const allocation of normalizeCompanyAllocations(expense.companyAllocations)) {
      totals[allocation.companyKey].expensesTotal += expense.amount * allocation.allocationPercent / 100;
    }

    totals.combined.expensesTotal += expense.amount;
  }

  for (const key of ["bakery", "cafe", "combined"] as const) {
    totals[key].totalRevenue = totals[key].feedmeRevenue + totals[key].cateringCollected;
    totals[key].netProfit = totals[key].totalRevenue - totals[key].expensesTotal;
  }

  return totals;
}

export function calculateExpenseSummary(expenses: ExpenseRecord[]) {
  const capturedTotal = expenses.reduce((sum, expense) => sum + expense.amount, 0);
  const approvedTotal = expenses
    .filter((expense) => expense.approved)
    .reduce((sum, expense) => sum + expense.amount, 0);
  const pendingTotal = capturedTotal - approvedTotal;
  const receiptCoveragePercent = expenses.length
    ? Math.round((expenses.filter((expense) => expense.receiptStatus === "Attached").length / expenses.length) * 100)
    : 0;

  return {
    capturedTotal,
    approvedTotal,
    pendingTotal,
    receiptCoveragePercent
  };
}

export function buildExpenseReceiptStoragePath(expense: Pick<ExpenseRecord, "id" | "date">, fileName: string) {
  const safeFileName = fileName
    .trim()
    .replace(/[/\\]/g, "-")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-");
  const finalFileName = safeFileName || "receipt";

  return `${expense.date}/${expense.id}-${finalFileName}`;
}

export function normalizePhase1Records(input: unknown): Phase1Records {
  const seeded = seedPhase1Records();
  const source = isRecord(input) ? input : {};
  const rawFeedMe = Array.isArray(source.feedmeSales) ? source.feedmeSales : seeded.feedmeSales;
  const rawExpenses = Array.isArray(source.expenses) ? source.expenses : seeded.expenses;
  const rawCatering = Array.isArray(source.cateringJobs) ? source.cateringJobs : seeded.cateringJobs;
  const rawWastage = Array.isArray(source.wastageLogs) ? source.wastageLogs : seeded.wastageLogs;

  return {
    feedmeSales: rawFeedMe.map((row, index) => {
      const fallback = seeded.feedmeSales[index] ?? seeded.feedmeSales[0];
      const record = isRecord(row) ? row : {};

      return normalizeSale({
        id: String(record.id ?? fallback.id),
        date: String(record.date ?? fallback.date),
        outlet: String(record.outlet ?? fallback.outlet),
        cash: toMoney(record.cash ?? fallback.cash),
        card: toMoney(record.card ?? fallback.card),
        tng: toMoney(record.tng ?? fallback.tng),
        duitnow: toMoney(record.duitnow ?? fallback.duitnow),
        other: toMoney(record.other ?? fallback.other),
        totalSales: toMoney(record.totalSales ?? fallback.totalSales),
        transactions: toMoney(record.transactions ?? fallback.transactions),
        averageSpend: toMoney(record.averageSpend ?? fallback.averageSpend),
        topProducts: parseTopProducts(record.topProducts ?? fallback.topProducts)
      });
    }),
    expenses: rawExpenses.map((row, index) => normalizeExpense(row, seeded.expenses[index] ?? seeded.expenses[0])),
    cateringJobs: rawCatering.map((row, index) => normalizeCatering(row, seeded.cateringJobs[index] ?? seeded.cateringJobs[0])),
    wastageLogs: rawWastage.map((row, index) => normalizeWastage(row, seeded.wastageLogs[index] ?? seeded.wastageLogs[0]))
  };
}

export function seedPhase1Records(): Phase1Records {
  return {
    feedmeSales: [
      {
        id: "feedme-001",
        date: "2026-06-10",
        outlet: "Atlantis",
        cash: 850,
        card: 1200,
        tng: 480,
        duitnow: 320,
        other: 0,
        totalSales: 2850,
        transactions: 116,
        averageSpend: 24.57,
        topProducts: ["Croissant", "Latte", "Canele"]
      },
      {
        id: "feedme-002",
        date: "2026-06-11",
        outlet: "Atlantis",
        cash: 910,
        card: 1320,
        tng: 520,
        duitnow: 390,
        other: 0,
        totalSales: 3140,
        transactions: 124,
        averageSpend: 25.32,
        topProducts: ["Pain au Chocolat", "Americano", "Croissant"]
      },
      {
        id: "feedme-003",
        date: "2026-06-12",
        outlet: "Atlantis",
        cash: 500,
        card: 720,
        tng: 310,
        duitnow: 185,
        other: 0,
        totalSales: 1715,
        transactions: 73,
        averageSpend: 23.49,
        topProducts: ["Flat White", "Canele"]
      },
      {
        id: "feedme-004",
        date: "2026-06-10",
        outlet: "Main Outlet",
        cash: 640,
        card: 980,
        tng: 450,
        duitnow: 310,
        other: 0,
        totalSales: 2380,
        transactions: 92,
        averageSpend: 25.87,
        topProducts: ["Sourdough", "Croissant", "Gift Box"]
      },
      {
        id: "feedme-005",
        date: "2026-06-11",
        outlet: "Main Outlet",
        cash: 700,
        card: 1040,
        tng: 510,
        duitnow: 350,
        other: 0,
        totalSales: 2600,
        transactions: 103,
        averageSpend: 25.24,
        topProducts: ["Gift Box", "Latte", "Canele"]
      }
    ],
    expenses: [
      {
        id: "expense-001",
        date: "2026-06-10",
        category: "Ingredients",
        supplier: "Premium Dairy",
        amount: 2480,
        receiptStatus: "Attached",
        approved: true,
        paid: false,
        notes: "Butter, cream, chocolate",
        companyAllocations: defaultCompanyAllocations
      },
      {
        id: "expense-002",
        date: "2026-06-11",
        category: "Packaging",
        supplier: "Box Studio",
        amount: 720,
        receiptStatus: "Attached",
        approved: true,
        paid: false,
        notes: "Gift box sleeves",
        companyAllocations: defaultCompanyAllocations
      },
      {
        id: "expense-003",
        date: "2026-06-11",
        category: "Staff Cost",
        supplier: "Part-time payroll",
        amount: 2400,
        receiptStatus: "Missing",
        approved: true,
        paid: false,
        notes: "Weekend production team",
        companyAllocations: defaultCompanyAllocations
      },
      {
        id: "expense-004",
        date: "2026-06-12",
        category: "Utilities",
        supplier: "TNB",
        amount: 850,
        receiptStatus: "Attached",
        approved: true,
        paid: false,
        notes: "Electricity accrual",
        companyAllocations: defaultCompanyAllocations
      },
      {
        id: "expense-005",
        date: "2026-06-13",
        category: "Delivery",
        supplier: "Lalamove",
        amount: 260,
        receiptStatus: "Missing",
        approved: false,
        paid: false,
        notes: "Pending proof",
        companyAllocations: defaultCompanyAllocations
      }
    ],
    cateringJobs: [
      {
        id: "cat-001",
        jobRef: "CAT-2026-001",
        client: "Eco World Breakfast",
        source: "Corporate client",
        eventDate: "2026-06-18",
        totalAmount: 3600,
        depositAmount: 1800,
        depositPaid: true,
        balanceAmount: 1800,
        balancePaid: false,
        invoiceStatus: "Issued",
        status: "Delivered",
        companyAllocations: defaultCompanyAllocations
      },
      {
        id: "cat-002",
        jobRef: "CAT-2026-002",
        client: "Jo Malone Dessert Table",
        source: "Event planner",
        eventDate: "2026-07-05",
        totalAmount: 5680,
        depositAmount: 2840,
        depositPaid: true,
        balanceAmount: 2840,
        balancePaid: false,
        invoiceStatus: "Draft",
        status: "Confirmed",
        companyAllocations: defaultCompanyAllocations
      },
      {
        id: "cat-003",
        jobRef: "CAT-2026-003",
        client: "Wedding Gift Boxes",
        source: "Xiaohongshu / RED",
        eventDate: "2026-08-20",
        totalAmount: 3000,
        depositAmount: 1500,
        depositPaid: false,
        balanceAmount: 1500,
        balancePaid: false,
        invoiceStatus: "Draft",
        status: "Quoted",
        companyAllocations: defaultCompanyAllocations
      }
    ],
    wastageLogs: [
      {
        id: "waste-001",
        date: "2026-06-10",
        outlet: "Atlantis",
        product: "Croissant",
        quantity: 8,
        unitCost: 8,
        reason: "Unsold"
      },
      {
        id: "waste-002",
        date: "2026-06-11",
        outlet: "Main Outlet",
        product: "Canele",
        quantity: 14,
        unitCost: 7.5,
        reason: "Damaged"
      },
      {
        id: "waste-003",
        date: "2026-06-12",
        outlet: "Atlantis",
        product: "Pain au Chocolat",
        quantity: 10,
        unitCost: 14.9,
        reason: "Overproduction"
      }
    ]
  };
}
