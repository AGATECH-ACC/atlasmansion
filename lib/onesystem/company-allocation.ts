export type CompanyKey = "bakery" | "cafe";
export type CompanySplitMode = CompanyKey | "custom";

export type CompanyAllocation = {
  companyKey: CompanyKey;
  allocationPercent: number;
};

export const COMPANY_SOURCE_TABLES = ["companies", "company_allocations", "company_finance_lines", "company_pnl_monthly"];

export const defaultCompanyAllocations: CompanyAllocation[] = [
  { companyKey: "bakery", allocationPercent: 100 }
];

export function companyDisplayName(companyKey: CompanyKey) {
  return companyKey === "bakery" ? "Atlas" : "Atlantis";
}

export function numberPercent(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 0;
}

export function allocationsFromMode(mode: CompanySplitMode, bakeryPercent = 50, cafePercent = 50): CompanyAllocation[] {
  if (mode === "bakery") {
    return [{ companyKey: "bakery", allocationPercent: 100 }];
  }

  if (mode === "cafe") {
    return [{ companyKey: "cafe", allocationPercent: 100 }];
  }

  const bakery = numberPercent(bakeryPercent);
  const cafe = numberPercent(cafePercent);

  const allocations: CompanyAllocation[] = [
    { companyKey: "bakery", allocationPercent: bakery },
    { companyKey: "cafe", allocationPercent: cafe }
  ];

  return allocations.filter((allocation) => allocation.allocationPercent > 0);
}

export function validateCompanyAllocations(allocations: CompanyAllocation[]) {
  const total = allocations.reduce((sum, allocation) => sum + numberPercent(allocation.allocationPercent), 0);
  return Math.abs(total - 100) <= 0.01;
}

export function allocationLabel(allocations: CompanyAllocation[]) {
  const normalized = normalizeCompanyAllocations(allocations);

  if (normalized.length === 1) {
    const allocation = normalized[0];
    return `${companyDisplayName(allocation.companyKey)} 100%`;
  }

  return normalized
    .map((allocation) => `${companyDisplayName(allocation.companyKey)} ${allocation.allocationPercent}%`)
    .join(" / ");
}

export function normalizeCompanyAllocations(input: unknown): CompanyAllocation[] {
  if (!Array.isArray(input)) return defaultCompanyAllocations;

  const allocations = input
    .map((allocation) => {
      if (!allocation || typeof allocation !== "object") return null;
      const row = allocation as Record<string, unknown>;
      const companyKey = row.companyKey === "cafe" ? "cafe" : row.companyKey === "bakery" ? "bakery" : null;
      if (!companyKey) return null;
      return {
        companyKey,
        allocationPercent: numberPercent(row.allocationPercent)
      };
    })
    .filter((allocation): allocation is CompanyAllocation => Boolean(allocation && allocation.allocationPercent > 0));

  return validateCompanyAllocations(allocations) ? allocations : defaultCompanyAllocations;
}

export function splitModeFromAllocations(allocations: CompanyAllocation[]): CompanySplitMode {
  const normalized = normalizeCompanyAllocations(allocations);

  if (normalized.length === 1 && normalized[0].allocationPercent === 100) {
    return normalized[0].companyKey;
  }

  return "custom";
}

export function percentForCompany(allocations: CompanyAllocation[], companyKey: CompanyKey) {
  return normalizeCompanyAllocations(allocations).find((allocation) => allocation.companyKey === companyKey)?.allocationPercent ?? 0;
}

export function allocationsFromRemoteRows(rows: Array<{ company_key?: string | null; allocation_percent?: number | null }>) {
  const allocations = rows
    .map((row) => ({
      companyKey: row.company_key === "cafe" ? "cafe" as const : row.company_key === "bakery" ? "bakery" as const : null,
      allocationPercent: numberPercent(row.allocation_percent)
    }))
    .filter((allocation): allocation is CompanyAllocation => Boolean(allocation.companyKey && allocation.allocationPercent > 0));

  return normalizeCompanyAllocations(allocations);
}
