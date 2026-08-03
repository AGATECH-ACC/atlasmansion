export type Outlet = "Main Outlet" | "Eco Botanic Kiosk";
export type ExpenseCategory =
  | "Ingredients"
  | "Packaging"
  | "Utilities"
  | "Staff Cost"
  | "Delivery"
  | "Misc";

export const feedmeSales = [
  { date: "2026-06-01", outlet: "Main Outlet" as Outlet, cash: 940, card: 1230, tng: 620, duitnow: 410 },
  { date: "2026-06-01", outlet: "Eco Botanic Kiosk" as Outlet, cash: 360, card: 480, tng: 310, duitnow: 120 },
  { date: "2026-06-02", outlet: "Main Outlet" as Outlet, cash: 880, card: 1320, tng: 690, duitnow: 330 },
  { date: "2026-06-02", outlet: "Eco Botanic Kiosk" as Outlet, cash: 410, card: 520, tng: 270, duitnow: 150 },
  { date: "2026-06-03", outlet: "Main Outlet" as Outlet, cash: 1020, card: 1410, tng: 740, duitnow: 390 }
];

export const cateringJobs = [
  {
    jobRef: "CAT-2026-001",
    client: "Senai Corporate Breakfast",
    eventDate: "2026-06-08",
    eventType: "Corporate",
    totalAmount: 3600,
    depositAmount: 1800,
    depositPaid: true,
    balanceAmount: 1800,
    balancePaid: false,
    status: "Delivered"
  },
  {
    jobRef: "CAT-2026-002",
    client: "Full Moon Gift Set",
    eventDate: "2026-06-14",
    eventType: "Gift Box",
    totalAmount: 1280,
    depositAmount: 640,
    depositPaid: true,
    balanceAmount: 640,
    balancePaid: false,
    status: "Confirmed"
  },
  {
    jobRef: "CAT-2026-003",
    client: "Wedding Dessert Table",
    eventDate: "2026-06-20",
    eventType: "Wedding",
    totalAmount: 5200,
    depositAmount: 2600,
    depositPaid: false,
    balanceAmount: 2600,
    balancePaid: false,
    status: "Quoted"
  }
];

export const expenses = [
  { date: "2026-06-01", category: "Ingredients" as ExpenseCategory, amount: 1680, description: "Butter, flour, chocolate" },
  { date: "2026-06-01", category: "Packaging" as ExpenseCategory, amount: 460, description: "Gift box sleeves" },
  { date: "2026-06-02", category: "Delivery" as ExpenseCategory, amount: 210, description: "Lalamove catering runs" },
  { date: "2026-06-03", category: "Utilities" as ExpenseCategory, amount: 780, description: "Electricity accrual" },
  { date: "2026-06-03", category: "Staff Cost" as ExpenseCategory, amount: 2450, description: "Part-time payroll" },
  { date: "2026-06-04", category: "Misc" as ExpenseCategory, amount: 190, description: "Repairs and small tools" }
];

export const ontology = {
  domains: [
    {
      name: "Finance",
      purpose: "Separate POS revenue, catering receivables, expenses, and monthly P&L.",
      entities: ["FeedMe Daily Sale", "Catering Job", "Expense", "Monthly P&L", "Payment Method"]
    },
    {
      name: "Catering CRM",
      purpose: "Track enquiry, quote, deposit, fulfillment, balance, invoice, and completion.",
      entities: ["Enquiry", "Quotation", "Deposit", "Event", "Invoice", "Client"]
    },
    {
      name: "Operations",
      purpose: "Control production, kiosk transfer, inventory, packaging, wastage, and replenishment.",
      entities: ["Production Batch", "Inventory Item", "Stock Count", "Transfer", "Damaged Goods"]
    }
  ],
  relationships: [
    "Outlet records many FeedMe Daily Sales",
    "Catering Job has one Client and many Payment Milestones",
    "Expense belongs to one normalized Expense Category",
    "Monthly P&L aggregates FeedMe Sales, Catering Income, and Expenses",
    "Production Batch consumes Inventory Items and supplies Outlets"
  ],
  sourceDocuments: ["AtlasMaison_ProjectBrief.md", "Business Recovery Blueprint pasted notes"]
};

export function money(value: number) {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    maximumFractionDigits: 0
  }).format(value);
}

export function feedmeTotal(row: (typeof feedmeSales)[number]) {
  return row.cash + row.card + row.tng + row.duitnow;
}
