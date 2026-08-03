import { z } from "zod";

import { defaultClient } from "@/lib/config/clients";

const moneyValue = z.coerce.number().finite().nonnegative();

export const feedMeImportRowSchema = z
  .object({
    sourceRowId: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
    outlet: z.string().min(1),
    cash: moneyValue.default(0),
    card: moneyValue.default(0),
    tng: moneyValue.default(0),
    duitnow: moneyValue.default(0),
    other: moneyValue.default(0),
    totalSales: moneyValue
  })
  .superRefine((row, ctx) => {
    const knownOutlet = defaultClient.outlets.some((outlet) => outlet.name === row.outlet);
    if (!knownOutlet) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["outlet"],
        message: "Unknown outlet. Map this row before approval."
      });
    }

    const methodTotal = row.cash + row.card + row.tng + row.duitnow + row.other;
    if (Math.abs(methodTotal - row.totalSales) > 0.01) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["totalSales"],
        message: "Payment method total does not match total sales."
      });
    }
  });

export const expenseDraftSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  category: z.enum(["ingredients", "packaging", "utilities", "staff", "delivery", "misc"]),
  amount: moneyValue,
  supplier: z.string().optional(),
  receiptFile: z.string().optional(),
  description: z.string().min(2)
});

export const cateringPaymentSchema = z
  .object({
    jobRef: z.string().min(1),
    totalAmount: moneyValue,
    depositAmount: moneyValue,
    balanceAmount: moneyValue
  })
  .superRefine((job, ctx) => {
    if (Math.abs(job.depositAmount + job.balanceAmount - job.totalAmount) > 0.01) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["balanceAmount"],
        message: "Deposit plus balance must equal total amount."
      });
    }
  });

export const stockCountSchema = z.object({
  inventoryItemId: z.string().uuid(),
  outletId: z.string().uuid(),
  quantity: moneyValue,
  countedBy: z.string().uuid().optional(),
  notes: z.string().optional()
});

export const outletTransferSchema = z
  .object({
    transferRef: z.string().min(1),
    fromOutletId: z.string().uuid(),
    toOutletId: z.string().uuid(),
    sentQuantity: moneyValue,
    receivedQuantity: moneyValue.optional()
  })
  .superRefine((transfer, ctx) => {
    if (transfer.fromOutletId === transfer.toOutletId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["toOutletId"],
        message: "Transfer destination must differ from source outlet."
      });
    }
  });

export const wastageLogSchema = z.object({
  outletId: z.string().uuid(),
  productId: z.string().uuid(),
  logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  quantity: moneyValue,
  reason: z.string().min(2),
  loggedBy: z.string().uuid().optional()
});

export const marketingPromotionSchema = z
  .object({
    campaignId: z.string().uuid().optional(),
    name: z.string().min(2),
    discountType: z.enum(["percent", "amount", "bundle"]).optional(),
    discountValue: moneyValue.optional(),
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").optional(),
    endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").optional()
  })
  .superRefine((promotion, ctx) => {
    if (promotion.discountValue && !promotion.discountType) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountType"],
        message: "Discount type is required when a promotion has a value."
      });
    }
  });

export const staffProfileSchema = z.object({
  fullName: z.string().min(2),
  role: z.enum(["owner", "manager", "staff", "accountant", "viewer"]),
  phone: z.string().optional(),
  outletIds: z.array(z.string().uuid()).default([])
});

export type FeedMeImportRow = z.infer<typeof feedMeImportRowSchema>;

export function validateFeedMeImportRows(rows: unknown[]) {
  return rows.map((row, index) => {
    const parsed = feedMeImportRowSchema.safeParse(row);
    return {
      index,
      status: parsed.success ? "accepted" : "rejected",
      data: parsed.success ? parsed.data : row,
      errors: parsed.success ? [] : parsed.error.issues.map((issue) => issue.message)
    };
  });
}

export function getDuplicateFeedMeKeys(rows: FeedMeImportRow[]) {
  const counts = new Map<string, number>();
  rows.forEach((row) => {
    const key = `${row.outlet}:${row.date}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return Array.from(counts.entries()).filter(([, count]) => count > 1).map(([key]) => key);
}
