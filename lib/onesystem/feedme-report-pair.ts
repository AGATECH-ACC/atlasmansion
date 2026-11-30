import type { FeedMeDailyReport } from "./feedme-daily-report";
import type { ProductSalesReportSummary } from "./feedme-product-report";

export function checkFeedMeReportPair(product: ProductSalesReportSummary | null, daily: FeedMeDailyReport | null): string | null {
  if (!product || !daily) return "Select both Product Sales and Daily Sales reports before saving.";
  if (daily.rows.length !== 1 || daily.start !== daily.end) return "Upload both reports for one business day only.";
  if (product.businessDate !== daily.rows[0].date || product.businessDate !== daily.start) return "Product Sales and Daily Sales must have the same business date.";
  if (product.merchant.trim().toLowerCase() !== daily.merchant.trim().toLowerCase()) return "Both reports must be for the same merchant.";
  if (!product.productRows.length || product.unmatchedProducts.length) return "Match all Product Sales items to the Product Catalog before saving.";
  if (!product.totalMatches || Math.round(product.totalSales * 100) !== Math.round(daily.rows[0].total_sales * 100)) return "Product Sales and Daily Sales totals must match. Check the reports before saving.";
  return null;
}
