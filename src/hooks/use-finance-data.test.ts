import { describe, it, expect } from "vitest";
import { effectiveIncomeAmount, type IncomeSource } from "./use-finance-data";

function source(overrides: Partial<Omit<IncomeSource, "history">> & { history: Array<{ id: string; amount: number; effectiveMonth: number; effectiveYear: number }> }): IncomeSource {
  const { history, ...rest } = overrides;
  return {
    id: "x", name: "test", recurring: true, payoutMonths: [],
    ...rest,
    history: history.map((h) => ({ ...h, sourceId: "x" })),
  };
}

describe("effectiveIncomeAmount", () => {
  it("carries a recurring source's latest entry forward across months (0-based)", () => {
    const salario = source({ history: [{ id: "1", amount: 8000000, effectiveMonth: 4, effectiveYear: 2026 }] });
    expect(effectiveIncomeAmount(salario, 4, 2026)).toBe(8000000); // May itself
    expect(effectiveIncomeAmount(salario, 11, 2026)).toBe(8000000); // December, still carried forward
    expect(effectiveIncomeAmount(salario, 0, 2026)).toBe(0); // January, before it took effect
  });

  it("only counts a non-recurring source in the exact month/year of its entry", () => {
    const oneOff = source({ recurring: false, history: [{ id: "1", amount: 100000, effectiveMonth: 3, effectiveYear: 2026 }] });
    expect(effectiveIncomeAmount(oneOff, 3, 2026)).toBe(100000);
    expect(effectiveIncomeAmount(oneOff, 4, 2026)).toBe(0);
    expect(effectiveIncomeAmount(oneOff, 3, 2027)).toBe(0);
  });

  it("restricts a recurring source to its payoutMonths, every year, without a new entry each year", () => {
    const prima = source({ payoutMonths: [5, 11], history: [{ id: "1", amount: 4000000, effectiveMonth: 5, effectiveYear: 2026 }] });
    expect(effectiveIncomeAmount(prima, 5, 2026)).toBe(4000000); // June 2026
    expect(effectiveIncomeAmount(prima, 11, 2026)).toBe(4000000); // December 2026
    expect(effectiveIncomeAmount(prima, 6, 2026)).toBe(0); // July 2026 — must not bleed over
    expect(effectiveIncomeAmount(prima, 5, 2027)).toBe(4000000); // June 2027 — recurs with no new entry
    expect(effectiveIncomeAmount(prima, 11, 2027)).toBe(4000000); // December 2027
    expect(effectiveIncomeAmount(prima, 0, 2027)).toBe(0); // January 2027
  });

  it("reflects a raise to a payoutMonths-restricted source with just one new entry", () => {
    const prima = source({
      payoutMonths: [5, 11],
      history: [
        { id: "1", amount: 4000000, effectiveMonth: 5, effectiveYear: 2026 },
        { id: "2", amount: 4500000, effectiveMonth: 0, effectiveYear: 2027 },
      ],
    });
    expect(effectiveIncomeAmount(prima, 11, 2026)).toBe(4000000);
    expect(effectiveIncomeAmount(prima, 5, 2027)).toBe(4500000);
  });
});
