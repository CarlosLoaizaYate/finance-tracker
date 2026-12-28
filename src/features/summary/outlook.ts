import {
  effectiveBudget, installmentAmountAt,
  type CardInstallment, type ExpenseItem, type ExpenseRecord, type FixedDepositGroup,
} from "@/hooks/use-finance-data";

export type Alert =
  | { kind: "cdt"; name: string; days: number } // days until maturity; negative once past it
  | { kind: "payment"; name: string; day: number; overdue: boolean }
  | { kind: "budget"; name: string; spent: number; budget: number };

const DAY = 86_400_000;
const CDT_NOTICE_DAYS = 15;
const PAYMENT_NOTICE_DAYS = 7;

/** What needs attention now. `records` may span several months; only today's month is used. */
export function buildAlerts({ today, deposits, items, records }: {
  today: Date; deposits: FixedDepositGroup[]; items: ExpenseItem[]; records: ExpenseRecord[];
}): Alert[] {
  const [year, month, day] = [today.getFullYear(), today.getMonth(), today.getDate()];
  const alerts: Alert[] = [];

  for (const group of deposits) {
    for (const cycle of group.cycles) {
      if (cycle.earnedInterest !== null) continue; // already closed or renewed
      const days = Math.round((Date.parse(cycle.endDate.slice(0, 10)) - Date.UTC(year, month, day)) / DAY);
      if (days <= CDT_NOTICE_DAYS) alerts.push({ kind: "cdt", name: group.name, days });
    }
  }

  const spentByItem = new Map<string, number>();
  records.filter((r) => r.year === year && r.month === month)
    .forEach((r) => spentByItem.set(r.itemId, (spentByItem.get(r.itemId) ?? 0) + r.realValue));

  for (const item of items) {
    const spent = spentByItem.get(item.id);
    if (item.isImportant && spent === undefined && item.defaultDay - day <= PAYMENT_NOTICE_DAYS) {
      alerts.push({ kind: "payment", name: item.name, day: item.defaultDay, overdue: item.defaultDay < day });
    }
    const budget = effectiveBudget(item, month, year);
    if (budget > 0 && spent !== undefined && spent > budget) alerts.push({ kind: "budget", name: item.name, spent, budget });
  }
  return alerts;
}

const HISTORY_MONTHS = 3;

/** Estimates how much this month will end up costing: what's recorded so far, plus what was
 * usually spent from this day to the end of the month over the last three months. Working from the
 * same stretch of earlier months keeps bills that always fall late in the month in the estimate.
 * Null when there are no earlier months to compare with. */
export function projectMonth({ today, items, records, installments }: {
  today: Date; items: ExpenseItem[]; records: ExpenseRecord[]; installments: CardInstallment[];
}): { spent: number; projected: number; monthsUsed: number } | null {
  const [year, month, day] = [today.getFullYear(), today.getMonth(), today.getDate()];
  const counted = new Set(items.filter((i) => !i.excludeFromTotal).map((i) => i.id));
  const inMonth = (abs: number) => records.filter((r) => counted.has(r.itemId) && r.year * 12 + r.month === abs);
  const total = (rows: ExpenseRecord[]) => rows.reduce((sum, r) => sum + r.realValue, 0);
  const afterToday = (rows: ExpenseRecord[]) => total(rows.filter((r) => r.day > day));

  const current = year * 12 + month;
  const history = Array.from({ length: HISTORY_MONTHS }, (_, i) => inMonth(current - 1 - i)).filter((rows) => rows.length > 0);
  if (history.length === 0) return null;

  const usualRest = history.reduce((sum, rows) => sum + afterToday(rows), 0) / history.length;
  const thisMonth = inMonth(current);
  const installmentsDue = installments.reduce((sum, ci) => sum + installmentAmountAt(ci, month, year), 0);
  const spent = total(thisMonth) + installmentsDue;
  // Payments already recorded with a later date are part of that usual rest, not on top of it.
  const rest = Math.max(0, usualRest - afterToday(thisMonth));
  return { spent, projected: Math.round(spent + rest), monthsUsed: history.length };
}
