/** First year offered in the year selectors. */
export const FIRST_YEAR = 2023;

/** Years to choose from, up to `lastYear`, so the lists never need a yearly update. */
export function yearsUpTo(lastYear: number): number[] {
  return Array.from({ length: Math.max(lastYear - FIRST_YEAR + 1, 1) }, (_, i) => FIRST_YEAR + i);
}

/** Last month (0-based) worth totalling in a year: the current one while the year is still
 * running, so income that has not arrived yet is left out; December once it is over. */
export function lastMonthOf(year: number, now: Date = new Date()): number {
  return year === now.getFullYear() ? now.getMonth() : 11;
}
