import { describe, it, expect } from "vitest";
import { btcPurchaseSchema, fundSnapshotSchema, stockSaleSchema, usdwPurchaseSchema } from "./trade-schemas";

const purchase = { date: "2026-12-24", copAmount: 500_000, commissionCop: 0, usdwAmount: 120.5, notes: "Wenia #1" };

describe("trade schemas", () => {
  it("accepts what the forms send", () => {
    expect(usdwPurchaseSchema.parse(purchase)).toEqual({ ...purchase, date: new Date("2026-12-24") });
    expect(usdwPurchaseSchema.safeParse({ ...purchase, notes: null, commissionCop: undefined }).success).toBe(true);
  });

  it.each([
    { copAmount: "500000" }, { copAmount: -1 }, { usdwAmount: 0 }, { commissionCop: -5 }, { date: "not a date" }, { date: null },
  ])("rejects %o", (bad) => {
    expect(usdwPurchaseSchema.safeParse({ ...purchase, ...bad }).success).toBe(false);
  });

  it("allows editing a single field, under the same rules, and drops unknown ones", () => {
    expect(btcPurchaseSchema.partial().parse({ btcAmount: 0.1, userId: "other" })).toEqual({ btcAmount: 0.1 });
    expect(btcPurchaseSchema.partial().safeParse({ btcAmount: -0.1 }).success).toBe(false);
  });

  it("rejects fractional shares and impossible months", () => {
    const sale = { investmentId: "i", quantity: 1, priceUnit: 10, commission: 0, saleDate: "2026-01-01" };
    expect(stockSaleSchema.safeParse(sale).success).toBe(true);
    expect(stockSaleSchema.safeParse({ ...sale, quantity: 1.5 }).success).toBe(false);
    const snapshot = { fundId: "f", day: 1, month: 12, year: 2026, currentValue: 10.6 };
    expect(fundSnapshotSchema.parse(snapshot)).toMatchObject({ currentValue: 11, contribution: 0, withdrawal: 0 });
    expect(fundSnapshotSchema.safeParse({ ...snapshot, month: 13 }).success).toBe(false);
  });
});
