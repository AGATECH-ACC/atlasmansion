import type { CompanyPnlMonthly } from "@/lib/db/types";

export type CompanyFilter = "combined" | "bakery" | "cafe";
export type MonthlyCompanyRollup = Pick<CompanyPnlMonthly,
  "company_key" | "month_start" | "total_revenue" | "total_expenses" | "outstanding_ar" | "net_profit"
>;

export function companyDisplayName(companyKey: CompanyFilter) {
  if (companyKey === "bakery") return "Atlas";
  if (companyKey === "cafe") return "Atlantis";
  return "Combined";
}

export function dashboardMonthLabel(month: string) {
  if (month === "all") return "All records";
  return new Intl.DateTimeFormat("en-MY", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${month}-01T00:00:00Z`));
}

export function dashboardMonths(rows: MonthlyCompanyRollup[]) {
  return [...new Set(rows.map(row => row.month_start.slice(0, 7)))].sort().reverse();
}

export function rollupCompanyPeriod(rows: MonthlyCompanyRollup[], company: CompanyFilter, month: string) {
  return rows
    .filter(row => row.company_key === company && (month === "all" || row.month_start.slice(0, 7) === month))
    .reduce((total, row) => ({
      ...total,
      total_revenue: total.total_revenue + Number(row.total_revenue ?? 0),
      total_expenses: total.total_expenses + Number(row.total_expenses ?? 0),
      outstanding_ar: total.outstanding_ar + Number(row.outstanding_ar ?? 0),
      net_profit: total.net_profit + Number(row.net_profit ?? 0)
    }), {
      company_key: company,
      company_name: companyDisplayName(company),
      total_revenue: 0,
      total_expenses: 0,
      outstanding_ar: 0,
      net_profit: 0
    });
}
