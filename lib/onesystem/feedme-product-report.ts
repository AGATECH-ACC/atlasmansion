import { productDisplayName, type ProductCatalogItem } from "./product-catalog";
import { feedMeReportHeader } from "./feedme-daily-report";

export type ProductSalesLine = {
  rowNumber: number;
  category: string;
  name: string;
  variant: string;
  code: string;
  qty: number;
  gross: number;
  discount: number;
  nett: number;
  matchedProductId: string | null;
  matchedProductName: string | null;
};

export type ProductSalesReportSummary = {
  type: "product-sales-xlsx";
  businessDate: string;
  merchant: string;
  totalSales: number;
  lineTotal: number;
  totalMatches: boolean;
  productRows: ProductSalesLine[];
  unmatchedProducts: ProductSalesLine[];
};

function numberValue(value: unknown) {
  if (value === "" || value == null) return 0;
  const parsed = Number(String(value).replace(/[,\s]|RM/gi, "").trim());
  if (!Number.isFinite(parsed)) throw new Error(`Invalid number in Product Sales report: ${String(value)}`);
  return parsed;
}

function normalizeProductToken(value: string) {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function catalogMatchKeys(product: ProductCatalogItem) {
  const names = new Set<string>();
  const name = normalizeProductToken(product.name);
  const display = normalizeProductToken(productDisplayName(product));
  const categoryName = normalizeProductToken(`${product.category} ${product.name}`);

  names.add(name);
  names.add(display);
  names.add(categoryName);

  if (product.orderCode) {
    names.add(normalizeProductToken(`${product.orderCode} ${product.name}`));
    names.add(normalizeProductToken(`${product.category} ${product.orderCode} ${product.name}`));
  }

  product.variants.forEach((variant) => {
    names.add(normalizeProductToken(`${product.name} ${variant.name}`));
    names.add(normalizeProductToken(`${product.category} ${product.name} ${variant.name}`));
  });

  return Array.from(names).filter(Boolean);
}

function createProductMatcher(products: ProductCatalogItem[]) {
  const exact = new Map<string, ProductCatalogItem>();

  products
    .filter((product) => product.active)
    .forEach((product) => {
      catalogMatchKeys(product).forEach((key) => {
        if (!exact.has(key)) {
          exact.set(key, product);
        }
      });
    });

  return (line: Pick<ProductSalesLine, "category" | "name" | "variant" | "code">) => {
    const candidates = [
      `${line.category} ${line.name} ${line.variant}`,
      `${line.name} ${line.variant}`,
      `${line.category} ${line.code} ${line.name}`,
      `${line.code} ${line.name}`,
      `${line.category} ${line.name}`,
      line.name
    ].map(normalizeProductToken).filter(Boolean);

    for (const candidate of candidates) {
      const match = exact.get(candidate);
      if (match) return match;
    }

    return null;
  };
}

export async function parseFeedMeProductSalesWorkbook(file: { arrayBuffer(): Promise<ArrayBuffer> }, productCatalog: ProductCatalogItem[]): Promise<ProductSalesReportSummary> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  if (workbook.SheetNames.length !== 1) throw new Error("Upload a single-sheet Product Sales report.");
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Array<string | number | Date | null>>(firstSheet, {
    header: 1,
    blankrows: true,
    defval: ""
  });
  const { start: businessDate, end, merchant } = feedMeReportHeader(rows);
  if (businessDate !== end) throw new Error("Product Sales must cover one business day. Export each day separately to keep daily records accurate.");
  const headerIndex = rows.findIndex((row) =>
    row.map((cell) => String(cell).trim().toLowerCase()).includes("category") &&
    row.map((cell) => String(cell).trim().toLowerCase()).includes("nett")
  );

  if (headerIndex < 0) {
    throw new Error("This is not a Product Sales report. Use Daily Sales upload for the daily payment report.");
  }

  const headers = rows[headerIndex].map((cell) => String(cell).trim().toLowerCase());
  const column = (name: string) => headers.indexOf(name);
  const matchProduct = createProductMatcher(productCatalog);
  const dataRows = rows.slice(headerIndex + 1);
  const reportTotalRow = dataRows.find((row) => {
    const category = String(row[column("category")] ?? "").trim();
    const name = String(row[column("name")] ?? "").trim();

    return !category && !name && numberValue(row[column("nett")]) > 0;
  });
  const productRows = dataRows.flatMap((row, rowIndex) => {
    const name = String(row[column("name")] ?? "").trim();

    if (!name) return [];

    const line: ProductSalesLine = {
      rowNumber: headerIndex + rowIndex + 2,
      category: String(row[column("category")] ?? "").trim(),
      name,
      variant: String(row[column("variant")] ?? "").trim(),
      code: String(row[column("code")] ?? "").trim(),
      qty: numberValue(row[column("qty")]),
      gross: numberValue(row[column("gross")]),
      discount: numberValue(row[column("bill discount")]) + numberValue(row[column("item discount")]),
      nett: numberValue(row[column("nett")]),
      matchedProductId: null,
      matchedProductName: null
    };
    const matchedProduct = matchProduct(line);

    return [{
      ...line,
      matchedProductId: matchedProduct?.id ?? null,
      matchedProductName: matchedProduct ? productDisplayName(matchedProduct) : null
    }];
  });
  const lineTotal = Number(productRows.reduce((sum, row) => sum + row.nett, 0).toFixed(2));
  const reportedTotal = reportTotalRow ? numberValue(reportTotalRow[column("nett")]) : lineTotal;
  const totalSales = Number(reportedTotal.toFixed(2));
  const totalMatches = Math.round(totalSales * 100) === Math.round(lineTotal * 100);
  const sourceDate = businessDate;
  return {
    type: "product-sales-xlsx",
    businessDate: sourceDate,
    merchant,
    totalSales,
    lineTotal,
    totalMatches,
    productRows,
    unmatchedProducts: productRows.filter((row) => !row.matchedProductName)
  };
}

