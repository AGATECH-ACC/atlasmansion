import { invoiceCompanyDetails, invoiceTotals, type InvoiceDraft } from "@/lib/onesystem/invoices";

let fontRequest: Promise<ArrayBuffer> | undefined;
function loadInvoiceFont() {
  fontRequest ??= fetch("/fonts/NotoSansSC-Invoice.ttf").then(response => {
    if (!response.ok) throw new Error("The invoice font could not be loaded. Please try again.");
    return response.arrayBuffer();
  }).catch(error => { fontRequest = undefined; throw error; });
  return fontRequest;
}

type PdfOptions = { balanceDue?: number; logoData?: Uint8Array | ArrayBuffer };

// A draft is not a payment receipt. A voided invoice must not imply money was received.
export function invoicePdfAmounts(total: number, status: string, balanceDue?: number) {
  const collectible = ["Issued", "Overdue", "Paid"].includes(status);
  const balance = status === "Paid" || status === "Voided" ? 0 : collectible && balanceDue !== undefined
    ? Math.min(total, Math.max(0, balanceDue)) : total;
  return { balance, paymentMade: collectible ? Math.round((total - balance) * 100) / 100 : 0 };
}

export async function createInvoicePdf(input: InvoiceDraft, status = "Draft", fontData?: ArrayBuffer | Uint8Array, options: PdfOptions = {}) {
  const [{ PDFDocument, StandardFonts, rgb }, { default: fontkit }] = await Promise.all([import("pdf-lib"), import("@pdf-lib/fontkit")]);
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(fontData ?? await loadInvoiceFont(), { subset: false });
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const ink = rgb(0.15, 0.16, 0.16), muted = rgb(0.43, 0.44, 0.44), red = rgb(0.56, 0.05, 0.07);
  const pale = rgb(0.96, 0.95, 0.95), lineColor = rgb(0.75, 0.75, 0.75);
  const money = (n: number) => n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const clean = (value: string) => value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").replace(/\t/g, " ");
  const supported = new Set(font.getCharacterSet());
  for (const char of clean(JSON.stringify(input.document))) {
    if (char !== "\n" && !supported.has(char.codePointAt(0)!)) throw new Error(`The PDF font does not support “${char}”. Please replace this character and try again.`);
  }
  pdf.setTitle(`Invoice ${input.invoiceRef}`); pdf.setAuthor(input.document.businessName);
  const totals = invoiceTotals(input.document);
  const amounts = invoicePdfAmounts(totals.total, status, options.balanceDue);
  let logo;
  if (input.companyKey === "cafe") {
    const bytes = options.logoData ?? await fetch("/brand/atlantis-bakehouse-logo.jpg").then(response => {
      if (!response.ok) throw new Error("The Atlantis invoice logo could not be loaded. Please try again.");
      return response.arrayBuffer();
    });
    if (!bytes) throw new Error("The Atlantis invoice logo could not be loaded.");
    logo = await pdf.embedJpg(bytes);
  }
  function wrap(value: string, width: number, size: number) {
    const lines: string[] = [];
    for (const paragraph of clean(value).split("\n")) {
      let line = "";
      for (const char of paragraph) {
        if (line && font.widthOfTextAtSize(line + char, size) > width) {
          const lastSpace = line.lastIndexOf(" ");
          if (lastSpace > line.length / 2) { lines.push(line.slice(0, lastSpace)); line = line.slice(lastSpace + 1) + char; }
          else { lines.push(line); line = char; }
        } else line += char;
      }
      lines.push(line);
    }
    return lines;
  }
  const dateLabel = (value: string) => value ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`)) : "Not specified";
  let page = pdf.addPage([595.28, 841.89]), y = 784;
  function right(value: string, end: number, top: number, size = 10, strong = false, color = ink) {
    const f = strong ? bold : font;
    page.drawText(value, { x: end - f.widthOfTextAtSize(value, size), y: top, size, font: f, color });
  }
  function nextPage() {
    page = pdf.addPage([595.28, 841.89]);
    page.drawText("INVOICE", { x: 44, y: 793, font: bold, size: 15, color: ink });
    right(`# ${input.invoiceRef} - ${status.toUpperCase()}`, 551, 795, 9);
    page.drawLine({ start: { x: 44, y: 778 }, end: { x: 551, y: 778 }, thickness: 0.5, color: lineColor });
    y = 753;
  }
  function ensure(height: number) { if (y - height < 65) nextPage(); }
  function text(value: string, x = 44, width = 507, size = 10, color = ink) {
    for (const line of wrap(value, width, size)) {
      ensure(size + 5);
      if (line) page.drawText(line, { x, y, size, font, color });
      y -= size + 5;
    }
  }
  // Match the supplied invoice: logo/issuer left; invoice and balance right.
  right("INVOICE", 551, 777, 29, false);
  right(`# ${input.invoiceRef}`, 551, 754, 11, true);
  right(status.toUpperCase(), 551, 736, 8, true, muted);
  right("Balance Due", 551, 711, 10, true);
  right(`MYR${money(amounts.balance)}`, 551, 694, 13, true);
  if (logo) { page.drawImage(logo, { x: 44, y: 731, width: 185, height: 185 * logo.height / logo.width }); y = 716; }
  text(input.document.businessName, 44, 285, 12);
  const businessDetails = input.document.businessDetails.trim() || invoiceCompanyDetails(input.companyKey).businessDetails;
  if (businessDetails) text(businessDetails, 44, 285, 9);
  y = Math.min(y - 27, 632);
  ensure(200);
  const billTop = y, billingPage = page;
  // Render the bounded metadata first so a long billing address can paginate safely.
  y = billTop - 25;
  for (const [label, value] of [["Invoice Date", dateLabel(input.invoiceDate)], ["Terms", input.document.paymentTerms || "Not specified"], ["Due Date", dateLabel(input.dueDate)]]) {
    page.drawText(`${label} :`, { x: 348, y, size: 9, font, color: ink });
    const top = y;
    for (const row of wrap(value, 111, 9)) { right(row, 551, y, 9); y -= 14; }
    y = Math.min(y - 8, top - 22);
  }
  const metadataBottom = y;
  y = billTop;
  text("Bill To", 44, 282, 10);
  const bill = input.document.billTo;
  text(bill.name, 44, 282, 11);
  for (const value of [bill.company.trim() === bill.name.trim() ? "" : bill.company, bill.address, bill.email, bill.phone]) {
    if (value.trim()) text(value, 44, 282, 9);
  }
  y = (page === billingPage ? Math.min(y, metadataBottom) : y) - 20;
  function tableHeader() {
    ensure(50);
    page.drawRectangle({ x: 44, y: y - 8, width: 507, height: 25, color: rgb(0.23, 0.24, 0.23) });
    for (const [label, x] of [["#", 54], ["Item & Description", 83], ["Qty", 390], ["Rate", 446], ["Amount", 507]] as const) page.drawText(label, { x, y, size: 9, font: regular, color: rgb(1, 1, 1) });
    y -= 29;
  }
  tableHeader();
  input.document.items.forEach((item, index) => {
    const lines = wrap([item.description, item.details?.trim()].filter(Boolean).join("\n"), 282, 10);
    const units = item.unit ? wrap(item.unit, 45, 9) : [];
    const height = Math.max(34, (Math.max(lines.length, units.length + 1)) * 15 + 22);
    if (y - Math.min(height, 650) < 65) { nextPage(); tableHeader(); }
    const top = y, rowStartPage = page;
    page.drawText(String(index + 1), { x: 55, y, size: 9, font, color: ink });
    for (const [value, end, width] of [[item.quantity.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 3 }), 411, 48], [money(item.unitPrice), 467, 50], [money(totals.lines[index]), 544, 70]] as const) {
      const size = Math.min(9, width / Math.max(font.widthOfTextAtSize(value, 1), 1));
      right(value, end, top, size);
    }
    units.forEach((unit, i) => right(unit, 411, top - 15 * (i + 1), 9, false, muted));
    lines.forEach((line, i) => {
      if (y < 80) { nextPage(); tableHeader(); }
      page.drawText(line, { x: 83, y, size: 10, font, color: i ? muted : ink }); y -= 15;
    });
    if (page === rowStartPage && y > top - (units.length + 1) * 15) y = top - (units.length + 1) * 15;
    y -= 12;
    page.drawLine({ start: { x: 44, y: y + 5 }, end: { x: 551, y: y + 5 }, thickness: 0.5, color: lineColor });
    y -= 10;
  });
  ensure(155); y -= 10;
  const sums: [string, string, boolean][] = [["Sub Total", money(totals.subtotal), false]];
  if (totals.discount) sums.push(["Discount", `(-) ${money(totals.discount)}`, false]);
  sums.push(["Total", `MYR${money(totals.total)}`, true], ["Payment Made", `(-) ${money(amounts.paymentMade)}`, false], ["Balance Due", `MYR${money(amounts.balance)}`, true]);
  for (const [label, value, strong] of sums) {
    if (label === "Balance Due") page.drawRectangle({ x: 298, y: y - 10, width: 253, height: 30, color: pale });
    right(label, 439, y, 10, strong);
    right(value, 544, y, 10, strong, label === "Payment Made" && amounts.paymentMade > 0 ? red : ink);
    y -= 28;
  }
  for (const [label, value] of [["Notes", input.document.notes], ["Terms & Conditions", input.document.paymentDetails]]) {
    if (!value.trim()) continue;
    ensure(65); y -= 16; text(label, 44, 507, 11); y -= 3; text(value, 44, 507, 9);
  }
  const pages = pdf.getPages();
  pages.forEach((p, index) => {
    p.drawLine({ start: { x: 44, y: 46 }, end: { x: 551, y: 46 }, thickness: 0.5, color: lineColor });
    p.drawText("Generated by AGA OneSystem", { x: 44, y: 30, size: 8, font, color: muted });
    const number = `Page ${index + 1} of ${pages.length}`;
    p.drawText(number, { x: 551 - font.widthOfTextAtSize(number, 8), y: 30, size: 8, font, color: muted });
  });
  return new Blob([new Uint8Array(await pdf.save())], { type: "application/pdf" });
}
