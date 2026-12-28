import { describe, it, expect } from "vitest";
import type { ExpenseItem, ExpenseRecord, FixedDepositGroup } from "@/hooks/use-finance-data";
import { buildAlerts, projectMonth } from "./outlook";

const today = new Date(2026, 11, 20); // December 20, local time

const item = (id: string, overrides: Partial<ExpenseItem> = {}): ExpenseItem => ({
  id, name: id, monthlyBudget: 0, defaultDay: 1, active: true, recurring: false, isImportant: false,
  excludeFromTotal: false, categoryId: "c", ...overrides,
});
let nextId = 0;
const spend = (itemId: string, month: number, day: number, realValue: number): ExpenseRecord =>
  ({ id: `r${nextId++}`, itemId, month, year: 2026, day, realValue, comment: "", paidWithCard: false });
const deposit = (name: string, endDate: string, earnedInterest: number | null = null) =>
  ({ id: name, name, cycles: [{ endDate, earnedInterest }] }) as unknown as FixedDepositGroup;

describe("buildAlerts", () => {
  it("warns about open CDTs maturing within 15 days or already matured", () => {
    const deposits = [
      deposit("soon", "2026-12-28T00:00:00.000Z"), deposit("past", "2026-12-19T00:00:00.000Z"),
      deposit("far", "2027-02-01T00:00:00.000Z"), deposit("closed", "2026-12-21T00:00:00.000Z", 500),
    ];
    expect(buildAlerts({ today, deposits, items: [], records: [] })).toEqual([
      { kind: "cdt", name: "soon", days: 8 }, { kind: "cdt", name: "past", days: -1 },
    ]);
  });

  it("warns about important payments not recorded this month that are due or nearly due", () => {
    const items = [
      item("rent", { isImportant: true, defaultDay: 5 }), item("card", { isImportant: true, defaultDay: 25 }),
      item("late", { isImportant: true, defaultDay: 30 }), item("paid", { isImportant: true }), item("other"),
    ];
    const records = [spend("paid", 11, 2, 100), spend("rent", 10, 5, 100)];
    expect(buildAlerts({ today, deposits: [], items, records })).toEqual([
      { kind: "payment", name: "rent", day: 5, overdue: true }, { kind: "payment", name: "card", day: 25, overdue: false },
    ]);
  });

  it("warns only when an item goes over its own budget", () => {
    const items = [item("food", { monthlyBudget: 100 }), item("exact", { monthlyBudget: 100 }), item("free")];
    const records = [spend("food", 11, 1, 80), spend("food", 11, 9, 30), spend("exact", 11, 1, 100), spend("free", 11, 1, 999)];
    expect(buildAlerts({ today, deposits: [], items, records })).toEqual([{ kind: "budget", name: "food", spent: 110, budget: 100 }]);
  });
});

describe("projectMonth", () => {
  const items = [item("a"), item("hidden", { excludeFromTotal: true })];

  it("adds what is usually spent after this day to what's recorded so far", () => {
    const records = [
      spend("a", 11, 3, 1000), spend("hidden", 11, 3, 9999),
      spend("a", 10, 3, 700), spend("a", 10, 25, 200), // November: 200 after the 20th
      spend("a", 9, 28, 400), // October: 400
    ];
    expect(projectMonth({ today, items, records, installments: [] })).toEqual({ spent: 1000, projected: 1300, monthsUsed: 2 });
  });

  it("doesn't count a payment already recorded with a later date twice", () => {
    const records = [spend("a", 11, 3, 1000), spend("a", 11, 28, 200), spend("a", 10, 28, 200)];
    expect(projectMonth({ today, items, records, installments: [] })?.projected).toBe(1200);
  });

  it("gives no estimate without earlier months", () => {
    expect(projectMonth({ today, items, records: [spend("a", 11, 3, 1000)], installments: [] })).toBeNull();
  });
});
