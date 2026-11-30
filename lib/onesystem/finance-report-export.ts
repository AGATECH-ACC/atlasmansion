import {
  reportBasis,
  type FinanceReport,
} from "@/lib/onesystem/finance-report";

export function reportFilename(report: FinanceReport) {
  return `PnL-${report.companyName}-${report.start}-${report.end}-${report.status.startsWith("Superseded") ? "superseded" : report.closed ? "closed" : "draft"}`;
}
export async function createFinanceWorkbook(report: FinanceReport) {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  function sheet(name: string, rows: (string | number)[][]) {
    // aoa_to_sheet writes text as string cells, never evaluates user text as formulas.
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = Array.from(
      { length: Math.max(...rows.map((r) => r.length)) },
      (_, i) => ({ wch: i === 0 ? 32 : 24 }),
    );
    for (const [key, cell] of Object.entries(ws))
      if (!key.startsWith("!") && typeof cell === "object" && cell.t === "n")
        cell.z = "#,##0.00;[Red](#,##0.00)";
    XLSX.utils.book_append_sheet(workbook, ws, name);
  }
  const summary: (string | number)[][] = [
    ["Profit & Loss", report.companyName],
    ["Period", `${report.start} to ${report.end}`],
    ["Status", report.status],
    ["Currency", "MYR"],
    ["Generated at", report.generatedAt],
    [],
    ["Account", "MYR"],
  ];
  for (const [group, label, total] of [
    ["revenue", "Total revenue", report.revenue],
    ["cogs", "Cost of sales", report.cogs],
    ["opex", "Operating expenses", report.opex],
  ] as const) {
    if (group === "opex")
      summary.push(["Gross profit", report.grossProfit], []);
    summary.push(
      ...report.categories
        .filter((c) => c.group === group)
        .map((c) => [c.category, c.amount]),
    );
    summary.push([label, total], []);
  }
  summary.push(
    ["Net profit / (loss)", report.netProfit],
    ["Current receivables for included sales", report.receivables],
  );
  sheet("P&L", summary);
  sheet("Monthly", [
    [
      "Month",
      "Revenue",
      "Cost of sales",
      "Gross profit",
      "Operating expenses",
      "Net profit",
    ],
    ...report.monthly.map((m) => [
      m.month,
      m.revenue,
      m.cogs,
      m.grossProfit,
      m.opex,
      m.netProfit,
    ]),
  ]);
  sheet("Transactions", [
    [
      "Date",
      "Company",
      "Group",
      "Category",
      "Reference",
      "MYR",
      "Current AR",
      "Source",
      "Record ID",
    ],
    ...report.lines.map((l) => [
      l.line_date,
      l.company_key,
      l.account_group,
      l.category,
      l.reference,
      Number(l.amount),
      Number(l.outstanding_ar),
      l.source_table,
      l.source_id,
    ]),
  ]);
  sheet("Reconciliation", [
    [
      "Date",
      "Reference",
      "Amount MYR",
      "Source",
      "Status",
      "Treatment",
      "Issue",
      "Reason",
      "Matched source",
      "Matched ID",
    ],
    ...report.review.map((r) => [
      r.line_date,
      r.reference,
      Number(r.amount),
      r.source_table,
      r.status,
      r.treatment ?? (r.eligible && !r.issue ? "include" : "excluded"),
      r.issue ?? "",
      r.reason ?? "",
      r.matched_table ?? "",
      r.matched_id ?? "",
    ]),
  ]);
  sheet("Basis & notes", [
    ["Reporting basis"],
    ...reportBasis.map((n) => [n]),
    ["Resolve all issues and confirm completeness before closing a month."],
  ]);
  return new Blob([XLSX.write(workbook, { bookType: "xlsx", type: "array" })], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export async function createFinancePdf(
  report: FinanceReport,
  fontData?: Uint8Array | ArrayBuffer,
) {
  const [{ PDFDocument, StandardFonts, rgb }, { default: fontkit }] =
    await Promise.all([import("pdf-lib"), import("@pdf-lib/fontkit")]);
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  let bytes = fontData;
  if (!bytes) {
    const response = await fetch("/fonts/NotoSansSC-Invoice.ttf");
    if (!response.ok)
      throw new Error("The PDF font could not be loaded. Try again.");
    bytes = await response.arrayBuffer();
  }
  const body = await pdf.embedFont(bytes, { subset: false }),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.12, 0.16, 0.18),
    muted = rgb(0.36, 0.4, 0.43),
    red = rgb(0.58, 0.07, 0.1),
    line = rgb(0.86, 0.87, 0.88);
  const clean = (s: string) =>
    s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").replace(/\t/g, " ");
  const supported = new Set(body.getCharacterSet());
  const safe = (s: string) =>
    [...clean(s)]
      .map((c) => (c === "\n" || supported.has(c.codePointAt(0)!) ? c : "?"))
      .join("");
  const num = (n: number) =>
    n.toLocaleString("en-MY", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  let page = pdf.addPage([595.28, 841.89]),
    y = 740;
  function header() {
    page.drawText("ATLAS MAISON  /  AGA OneSystem", {
      x: 42,
      y: 796,
      size: 10,
      font: bold,
      color: red,
    });
    page.drawText("Profit & Loss", {
      x: 42,
      y: 767,
      size: 22,
      font: bold,
      color: ink,
    });
    page.drawText(
      `${report.companyName} | ${report.start} to ${report.end} | MYR`,
      { x: 42, y: 747, size: 10, font: body, color: muted },
    );
    y = 721;
  }
  function ensure(height: number) {
    if (y - height < 52) {
      page = pdf.addPage([595.28, 841.89]);
      header();
    }
  }
  function wrap(text: string, width: number, size: number) {
    const result: string[] = [];
    for (const paragraph of safe(text).split("\n")) {
      let part = "";
      for (const char of paragraph) {
        if (part && body.widthOfTextAtSize(part + char, size) > width) {
          const space = part.lastIndexOf(" ");
          if (space > part.length / 2) {
            result.push(part.slice(0, space));
            part = part.slice(space + 1) + char;
          } else {
            result.push(part);
            part = char;
          }
        } else part += char;
      }
      result.push(part);
    }
    return result;
  }
  function paragraph(text: string, size = 9, color = muted) {
    for (const row of wrap(text, 510, size)) {
      ensure(size + 7);
      page.drawText(row, { x: 42, y, size, font: body, color });
      y -= size + 6;
    }
    y -= 5;
  }
  function heading(text: string) {
    ensure(35);
    y -= 8;
    page.drawText(text, { x: 42, y, size: 12, font: bold, color: ink });
    y -= 22;
  }
  function amountRow(label: string, amount: number, strong = false) {
    const rows = wrap(label, 380, 10);
    ensure(rows.length * 16 + 24);
    for (const [i, row] of rows.entries())
      page.drawText(row, {
        x: strong ? 42 : 54,
        y: y - i * 16,
        size: 10,
        font: body,
        color: ink,
      });
    const value = num(amount),
      f = strong ? bold : body;
    page.drawText(value, {
      x: 552 - f.widthOfTextAtSize(value, 10),
      y,
      size: 10,
      font: f,
      color: ink,
    });
    y -= rows.length * 16 + 6;
    if (strong) {
      page.drawLine({
        start: { x: 42, y: y + 1 },
        end: { x: 552, y: y + 1 },
        thickness: 0.6,
        color: line,
      });
      y -= 12;
    }
  }
  header();
  paragraph(report.status, 10, report.issues.length ? red : muted);
  for (const [group, label, total] of [
    ["revenue", "Revenue", report.revenue],
    ["cogs", "Cost of sales", report.cogs],
    ["opex", "Operating expenses", report.opex],
  ] as const) {
    if (group === "opex") amountRow("Gross profit", report.grossProfit, true);
    heading(label);
    const categories = report.categories.filter((c) => c.group === group);
    if (!categories.length) paragraph("No recorded entries.");
    for (const c of categories) amountRow(c.category, c.amount);
    amountRow(`Total ${label.toLowerCase()}`, total, true);
  }
  amountRow("Net profit / (loss)", report.netProfit, true);
  paragraph(
    `Current receivables for included sales: MYR ${num(report.receivables)}`,
  );
  heading("Monthly comparison");
  for (const m of report.monthly) {
    ensure(48);
    paragraph(
      `${m.month} | Revenue ${num(m.revenue)} | Costs ${num(m.cogs + m.opex)}`,
    );
    amountRow("Net profit / (loss)", m.netProfit);
  }
  heading("Review & completeness");
  if (!report.issues.length)
    paragraph(
      "No unresolved source issues. Completeness of stock, payroll, accruals and tax still requires owner review.",
    );
  for (const r of report.issues)
    paragraph(
      `${r.line_date} | ${r.reference} | MYR ${num(Number(r.amount))} | ${r.issue}`,
    );
  const duplicates = report.review.filter(
    (r) => r.treatment === "duplicate" || r.treatment === "balance_sheet",
  );
  if (duplicates.length)
    paragraph(
      `${duplicates.length} reconciled duplicate / balance-sheet records excluded. See the Excel reconciliation sheet for links and reasons.`,
    );
  heading("Reporting basis");
  for (const note of reportBasis) paragraph(note);
  paragraph(
    `Generated: ${report.generatedAt}. Transaction detail is included in the Excel workbook.`,
  );
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    p.drawText(
      `${report.closed ? "Closed report" : "Draft management report"}  |  ${i + 1} / ${pages.length}`,
      { x: 42, y: 29, size: 8, font: body, color: muted },
    );
  });
  pdf.setTitle(`P&L ${report.companyName} ${report.start} to ${report.end}`);
  pdf.setAuthor("Atlas Maison / AGA OneSystem");
  return new Blob([new Uint8Array(await pdf.save())], {
    type: "application/pdf",
  });
}
