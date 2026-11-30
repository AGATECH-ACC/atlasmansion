export type SalesTrendInterval = "day" | "week";

type SalesTrendRow = { date: string; totalSales: number };
export type SalesTrendPoint = {
  label: string;
  dateLabel: string;
  start: string;
  end: string;
  sales: number;
  reportingDays: number;
};

const DAY = 86_400_000;
const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10);
const monday = (time: number) => time - ((new Date(time).getUTCDay() + 6) % 7) * DAY;

// Group date-only business records in UTC so the viewing device's timezone
// cannot move a sale into a different day or week. Month-edge weeks are partial.
export function buildSalesTrend(rows: readonly SalesTrendRow[], month: string, interval: SalesTrendInterval = "day"): SalesTrendPoint[] {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
  const monthStart = Date.parse(`${month}-01T00:00:00Z`);
  const last = new Date(monthStart);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const monthEnd = last.getTime();
  const firstMonday = monday(monthStart);
  const groups = new Map<number, { cents: number; days: Set<string> }>();

  for (const row of rows) {
    if (!row.date.startsWith(`${month}-`) || !Number.isFinite(row.totalSales)) continue;
    const day = Date.parse(`${row.date}T00:00:00Z`);
    if (!Number.isFinite(day) || isoDate(day) !== row.date) continue;
    const key = interval === "week" ? monday(day) : day;
    const group = groups.get(key) ?? { cents: 0, days: new Set<string>() };
    group.cents += Math.round(row.totalSales * 100);
    group.days.add(row.date);
    groups.set(key, group);
  }

  const monthLabel = new Intl.DateTimeFormat("en-MY", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(monthStart));
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([key, group]) => {
    const start = isoDate(Math.max(key, monthStart));
    const end = isoDate(interval === "week" ? Math.min(key + 6 * DAY, monthEnd) : key);
    return {
      label: interval === "week" ? `W${Math.round((key - firstMonday) / (7 * DAY)) + 1}` : start.slice(-2),
      dateLabel: interval === "week" ? `${Number(start.slice(-2))}–${Number(end.slice(-2))} ${monthLabel}` : start,
      start, end, sales: group.cents / 100, reportingDays: group.days.size,
    };
  });
}
