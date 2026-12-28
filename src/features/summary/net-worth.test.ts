import { describe, it, expect } from "vitest";
import { installmentAmountAt, type CardInstallment, type CashAccount } from "@/hooks/use-finance-data";
import { cashAt, pendingInstallmentsAt } from "./net-worth";

const month = (year: number, oneBased: number) => year * 12 + oneBased - 1;

function account(id: string, balances: [string, number][]): CashAccount {
  return {
    id, name: id, createdAt: "2026-01-01",
    balances: balances.map(([date, balance], i) => ({ id: `${id}${i}`, accountId: id, date: `${date}T00:00:00.000Z`, balance })),
  };
}

describe("cashAt", () => {
  const accounts = [
    account("bank", [["2026-03-31", 500], ["2026-03-01", 900], ["2026-05-10", 700]]),
    account("wallet", [["2026-04-02", 50]]),
  ];

  it("uses each account's last balance up to that month, whatever order they come in", () => {
    expect(cashAt(accounts, month(2026, 2))).toBe(0);
    expect(cashAt(accounts, month(2026, 3))).toBe(500);
    expect(cashAt(accounts, month(2026, 4))).toBe(550); // bank carries March forward
    expect(cashAt(accounts, month(2026, 12))).toBe(750);
  });
});

describe("pendingInstallmentsAt", () => {
  const fridge: CardInstallment = {
    id: "c", name: "Fridge", totalAmount: 1000, installments: 3, startMonth: 10, startYear: 2026, // November
    categoryId: null, notes: "", createdAt: "2026-10-20T00:00:00.000Z",
  };

  it("owes the full amount before the first installment and nothing after the last", () => {
    expect(pendingInstallmentsAt([fridge], month(2026, 9))).toBe(0); // not bought yet
    expect(pendingInstallmentsAt([fridge], month(2026, 10))).toBe(1000);
    expect(pendingInstallmentsAt([fridge], month(2027, 1))).toBe(0);
    expect(pendingInstallmentsAt([fridge], month(2027, 6))).toBe(0);
  });

  it("always equals the installments still to be charged as expenses", () => {
    expect(pendingInstallmentsAt([fridge], month(2026, 11)))
      .toBe(installmentAmountAt(fridge, 11, 2026) + installmentAmountAt(fridge, 0, 2027));
    expect(pendingInstallmentsAt([fridge], month(2026, 12))).toBe(installmentAmountAt(fridge, 0, 2027));
  });
});
