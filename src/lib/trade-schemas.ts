import { z } from "zod";

// Request bodies for the routes that record purchases, sales and values. Creating uses the schema
// as is and editing uses `.partial()`, so both accept exactly the same values.

const date = z.string().min(1).pipe(z.coerce.date());
const amount = z.number().positive();
const fee = z.number().min(0);
const notes = z.string().nullish().transform((value) => value ?? undefined);

export const usdwPurchaseSchema = z.object({ date, copAmount: amount, commissionCop: fee.optional(), usdwAmount: amount, notes });
export const usdwSaleSchema = z.object({
  date, usdwAmount: amount, commissionCop: fee.optional(), copReceived: amount, isExpense: z.boolean().optional(), notes,
});
export const btcPurchaseSchema = z.object({ date, usdwAmount: amount, commissionUsdw: fee.optional(), btcPriceUsdw: amount, btcAmount: amount, notes });
export const solPurchaseSchema = z.object({ date, usdwAmount: amount, commissionUsdw: fee.optional(), solPriceUsdw: amount, solAmount: amount, notes });
export const btcSaleSchema = z.object({ date, btcAmount: amount, commissionUsdw: fee.optional(), btcPriceUsdw: amount, usdwReceived: amount, notes });
export const solSaleSchema = z.object({ date, solAmount: amount, commissionUsdw: fee.optional(), solPriceUsdw: amount, usdwReceived: amount, notes });

const stockTrade = { investmentId: z.string().min(1), quantity: z.number().int().positive(), priceUnit: amount, commission: fee, notes };
export const stockTransactionSchema = z.object({ ...stockTrade, transactionDate: date });
export const stockSaleSchema = z.object({ ...stockTrade, saleDate: date });

const month = z.number().int().min(1).max(12);
const year = z.number().int().min(2000).max(2100);
const wholeCop = z.number().min(0).max(2_147_483_647).transform(Math.round); // 32-bit integer columns

export const stockPriceSnapshotSchema = z.object({ investmentId: z.string().min(1), month, year, pricePerShare: fee });
export const fundSchema = z.object({
  name: z.string().trim().min(1), color: z.string().min(1), baseCapital: wholeCop,
  typeId: z.string().optional(), startDate: date.optional(),
});
export const fundSnapshotSchema = z.object({
  fundId: z.string().min(1), day: z.number().int().min(1).max(31), month, year,
  currentValue: wholeCop, contribution: wholeCop.default(0), withdrawal: wholeCop.default(0),
});
