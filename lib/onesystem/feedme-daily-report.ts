// FeedMe daily reports contain a summary row followed by one row per business day.
// Keep dates explicit and reconcile in cents; product reports cannot supply tenders.
export type FeedMeDailyReportRow = {
  date: string;
  total_sales: number;
  cash: number;
  card: number;
  tng: number;
  duitnow: number;
  other: number;
  source_row_number: number;
  raw_data: Record<string, string | number>;
};
export type FeedMeDailyReport = {
  merchant: string;
  start: string;
  end: string;
  totalSales: number;
  rows: FeedMeDailyReportRow[];
};

export function feedMeDate(value: unknown): string {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  }
  const match = String(value ?? "").trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!match) throw new Error(`Invalid business date: ${String(value)}. Use a daily report with dated rows.`);
  const [, day, month, year] = match;
  const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  if (!Number.isFinite(Date.parse(iso)) || new Date(iso).toISOString().slice(0, 10) !== iso) throw new Error(`Invalid business date: ${String(value)}`);
  return iso;
}

export function feedMeReportHeader(rows: unknown[][]) {
  const lines = rows.map(row => row.map(cell => String(cell ?? "")).join(" ").trim());
  const dateLine = lines.find(line => /^Date\s*:/i.test(line));
  const dates = dateLine?.match(/\d{1,2}[/-]\d{1,2}[/-]\d{4}/g);
  if (!dates || dates.length !== 2) throw new Error("The report must include its business date range. No date has been assumed.");
  const [start, end] = dates.map(feedMeDate);
  if (start > end) throw new Error("The report date range is reversed.");
  const merchant = lines.find(line => /^Merchant\s*:/i.test(line))?.replace(/^Merchant\s*:\s*/i, "").trim();
  if (!merchant) throw new Error("The report is missing its merchant name.");
  return { start, end, merchant };
}

function cents(value: unknown, label: string): number {
  if (value === "" || value == null) return 0;
  const text = String(value).replace(/RM|[,\s]/gi, "");
  const number = Number(text);
  if (!Number.isFinite(number) || Math.abs(number * 100 - Math.round(number * 100)) > 0.00001) throw new Error(`Invalid amount in ${label}: ${String(value)}`);
  return Math.round(number * 100);
}

export function parseFeedMeDailyRows(sheet: unknown[][]): FeedMeDailyReport {
  const header = feedMeReportHeader(sheet);
  const index = sheet.findIndex(row => row.some(cell => String(cell).trim().toLowerCase() === "time") && row.some(cell => String(cell).trim().toLowerCase() === "nett"));
  if (index < 0) throw new Error("This is not a FeedMe Daily Sales report. Use Product Sales upload for product reports.");
  const columns = sheet[index].map(cell => String(cell ?? "").trim().toLowerCase());
  if (new Set(columns.filter(Boolean)).size !== columns.filter(Boolean).length) throw new Error("Duplicate columns in Daily Sales report.");
  for (const name of ["time", "name", "qty", "pax", "gross", "discount", "sst", "sc", "other charge", "delivery fee", "rounding", "nett"]) {
    if (!columns.includes(name)) throw new Error(`Daily Sales report is missing the ${name} column.`);
  }
  const nettIndex = columns.indexOf("nett");
  const tenderColumns = columns.map((name, i) => ({ name, i })).filter(({ name, i }) => name && i > nettIndex);
  if (!tenderColumns.length) throw new Error("Daily Sales report has no payment method columns.");
  const rows: FeedMeDailyReportRow[] = [];
  const summaries: unknown[][] = [];
  const seen = new Set<string>();
  for (let i = index + 1; i < sheet.length; i++) {
    const raw = sheet[i];
    if (!raw.some(cell => cell !== "" && cell != null)) continue;
    const get = (name: string) => raw[columns.indexOf(name)];
    if (!String(get("time") ?? "").trim() && !String(get("name") ?? "").trim()) {
      summaries.push(raw);
      continue;
    }
    const date = feedMeDate(get("time"));
    if (date < header.start || date > header.end) throw new Error(`${date} is outside the report date range.`);
    if (seen.has(date)) throw new Error(`Duplicate daily row for ${date}. Export one daily row per merchant and date.`);
    seen.add(date);
    if (String(get("name") ?? "").trim().toLowerCase() !== header.merchant.toLowerCase()) throw new Error(`Merchant on ${date} does not match ${header.merchant}.`);
    const total = cents(get("nett"), "nett");
    if (total < 0) throw new Error(`Negative daily sales on ${date} require manual review.`);
    const expected = ["gross", "discount", "sst", "sc", "other charge", "delivery fee", "rounding"].reduce((sum, name) => sum + cents(get(name), name), 0);
    if (expected !== total) throw new Error(`Gross, discounts and charges do not reconcile to nett on ${date}.`);
    const payments = { cash: 0, card: 0, tng: 0, duitnow: 0, other: 0 };
    for (const { name, i: col } of tenderColumns) {
      const normalized = name.replace(/[^a-z0-9]/g, "");
      const key = normalized === "cash" ? "cash" : ["creditcard", "debitcard", "card"].includes(normalized) ? "card" : ["tng", "touchngo", "touchn go"].includes(normalized) ? "tng" : normalized === "duitnow" ? "duitnow" : "other";
      const amount = cents(raw[col], name);
      if (amount < 0) throw new Error(`Negative ${name} on ${date} requires manual review.`);
      payments[key] += amount;
    }
    if (Object.values(payments).reduce((sum, amount) => sum + amount, 0) !== total) throw new Error(`Payment methods do not add up to nett on ${date}.`);
    rows.push({ date, total_sales: total / 100, cash: payments.cash / 100, card: payments.card / 100, tng: payments.tng / 100, duitnow: payments.duitnow / 100, other: payments.other / 100, source_row_number: i + 1,
      raw_data: Object.fromEntries(columns.filter(Boolean).map(name => [name, get(name) instanceof Date ? feedMeDate(get(name)) : String(get(name) ?? "")])) });
  }
  if (!rows.length) throw new Error("No dated daily rows found. Summary-only reports cannot be imported as daily sales.");
  // The undated summary is a checksum, never another sale. Check every financial column.
  if (summaries.length > 1) throw new Error("Multiple summary rows found. Export a single merchant report.");
  if (summaries.length) {
    for (const name of columns.slice(columns.indexOf("gross")).filter(Boolean)) {
      const total = rows.reduce((sum, row) => sum + cents(row.raw_data[name], name), 0);
      if (total !== cents(summaries[0][columns.indexOf(name)], name)) throw new Error(`Daily rows do not match the report summary for ${name}.`);
    }
  }
  return { ...header, rows, totalSales: rows.reduce((sum, row) => sum + Math.round(row.total_sales * 100), 0) / 100 };
}

export async function parseFeedMeDailyWorkbook(file: { arrayBuffer(): Promise<ArrayBuffer> }): Promise<FeedMeDailyReport> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  if (workbook.SheetNames.length !== 1) throw new Error("Upload a single-sheet FeedMe Daily Sales export.");
  return parseFeedMeDailyRows(XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]], { header: 1, blankrows: true, defval: "" }));
}
