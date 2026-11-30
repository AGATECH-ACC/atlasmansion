export type FinanceCompany = "combined" | "bakery" | "cafe";
export type AccountGroup = "revenue" | "cogs" | "opex";
export type FinanceLine = {
  source_table: string;
  source_id: string;
  line_date: string;
  reference: string;
  company_key: "bakery" | "cafe";
  account_group: AccountGroup;
  category: string;
  amount: number;
  outstanding_ar: number;
};
export type FinanceReview = {
  source_table: string;
  source_id: string;
  line_date: string;
  reference: string;
  amount: number;
  account_group: AccountGroup;
  category: string;
  company_key: string | null;
  status: string;
  eligible: boolean;
  needs_review: boolean;
  outstanding_ar: number;
  allocation_owner: string | null;
  treatment: "include" | "duplicate" | "balance_sheet" | null;
  matched_table: string | null;
  matched_id: string | null;
  reason: string | null;
  reporting_company: string | null;
  reporting_group: AccountGroup;
  reporting_category: string;
  issue: string | null;
};
export type FinanceDataset = {
  version: number;
  start: string;
  end: string;
  generated_at: string;
  lines: FinanceLine[];
  review: FinanceReview[];
};
export type FinanceReport = ReturnType<typeof buildFinanceReport>;
export const financeCompanyName = (key: FinanceCompany) =>
  key === "bakery" ? "Atlas" : key === "cafe" ? "Atlantis" : "Combined";
export const financeMoney = (n: number) =>
  new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(
    n,
  );
export const reportBasis = [
  "Management P&L in MYR. Approved POS sales use business date; issued standalone invoices use invoice date; delivered catering jobs use event date; Event Sales use sale date.",
  "A catering invoice linked to a job is represented by that job, not counted again. Imported invoices and supplier bills require reconciliation. Unresolved records and unapproved entries are excluded and listed for review.",
  "Ingredients and packaging are recorded as cost of sales on expense date. Opening/closing stock, depreciation, tax and other accruals must be entered as dated adjustments where applicable. This is a recorded-cost management report, not statutory financial statements.",
  "Payments, supplier payouts and loan principal are not additional income or expenses. Bill/expense duplicates are linked once. Balance-sheet items are excluded with a reason.",
  "Outstanding receivables are the current balance of included sales dated within the selected period, not a historical aged receivables statement. Closed reports preserve the balance at closing.",
];
const cents = (n: number) => Math.round(Number(n) * 100);
export function monthRange(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    throw new Error("Choose a valid month.");
  const [y, m] = month.split("-").map(Number);
  return {
    start: `${month}-01`,
    end: `${month}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}`,
  };
}
function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export function buildFinanceReport(
  data: FinanceDataset,
  company: FinanceCompany,
  start: string,
  end: string,
  closed = false,
) {
  if (!validDate(start) || !validDate(end) || start > end)
    throw new Error("Choose a valid report period.");
  const lines = data.lines.filter(
    (l) =>
      l.line_date >= start &&
      l.line_date <= end &&
      (company === "combined" || l.company_key === company),
  );
  // Unallocated issues remain visible for each company; they must not disappear behind a filter.
  const review = data.review.filter(
    (r) =>
      r.line_date >= start &&
      r.line_date <= end &&
      (company === "combined" ||
        !r.reporting_company ||
        r.reporting_company === company),
  );
  const issues = review.filter((r) => r.issue);
  const categories = new Map<
    string,
    { group: AccountGroup; category: string; cents: number }
  >();
  const monthly = new Map<
    string,
    { month: string; revenue: number; cogs: number; opex: number }
  >();
  let revenue = 0,
    cogs = 0,
    opex = 0,
    ar = 0;
  for (const l of lines) {
    const amount = cents(l.amount);
    ar += cents(l.outstanding_ar);
    if (l.account_group === "revenue") revenue += amount;
    else if (l.account_group === "cogs") cogs += amount;
    else opex += amount;
    const key = `${l.account_group}:${l.category}`;
    const c = categories.get(key) ?? {
      group: l.account_group,
      category: l.category,
      cents: 0,
    };
    c.cents += amount;
    categories.set(key, c);
    const month = l.line_date.slice(0, 7),
      m = monthly.get(month) ?? { month, revenue: 0, cogs: 0, opex: 0 };
    m[l.account_group] += amount;
    monthly.set(month, m);
  }
  return {
    company,
    companyName: financeCompanyName(company),
    start,
    end,
    generatedAt: data.generated_at,
    closed,
    status: closed
      ? "Closed"
      : issues.length
        ? "Draft - review required"
        : "Draft - ready for owner review",
    lines,
    review,
    issues,
    revenue: revenue / 100,
    cogs: cogs / 100,
    grossProfit: (revenue - cogs) / 100,
    opex: opex / 100,
    netProfit: (revenue - cogs - opex) / 100,
    receivables: ar / 100,
    categories: [...categories.values()]
      .map((c) => ({ ...c, amount: c.cents / 100 }))
      .sort((a, b) => a.category.localeCompare(b.category)),
    monthly: [...monthly.values()]
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((m) => ({
        month: m.month,
        revenue: m.revenue / 100,
        cogs: m.cogs / 100,
        grossProfit: (m.revenue - m.cogs) / 100,
        opex: m.opex / 100,
        netProfit: (m.revenue - m.cogs - m.opex) / 100,
      })),
  };
}
export async function loadFinanceDataset(
  client: NonNullable<
    ReturnType<
      typeof import("@/lib/supabase/browser").createBrowserSupabaseClient
    >
  >,
) {
  const { data, error } = await client.rpc("finance_report", {
    p_start: "1900-01-01",
    p_end: "9999-12-31",
  });
  if (error) throw new Error(error.message);
  if (
    !data ||
    typeof data !== "object" ||
    !Array.isArray((data as unknown as FinanceDataset).lines)
  )
    throw new Error("The finance report could not be loaded.");
  return data as unknown as FinanceDataset;
}
