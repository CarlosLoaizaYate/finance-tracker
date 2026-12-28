import { describe, expect, it } from "vitest";
import { lastMonthOf, yearsUpTo } from "./years";

describe("yearsUpTo", () => {
  it("includes the last year and keeps growing", () => {
    expect(yearsUpTo(2027)).toEqual([2023, 2024, 2025, 2026, 2027]);
    expect(yearsUpTo(2031).at(-1)).toBe(2031);
  });
});

describe("lastMonthOf", () => {
  const january = new Date(2027, 0, 1);
  it("stops at the current month in the current year", () => {
    expect(lastMonthOf(2027, january)).toBe(0);
    expect(lastMonthOf(2027, new Date(2027, 7, 15))).toBe(7);
  });
  it("covers the whole of a past year", () => {
    expect(lastMonthOf(2026, january)).toBe(11);
  });
});
