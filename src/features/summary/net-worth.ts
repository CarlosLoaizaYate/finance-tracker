import type { CardInstallment, CashAccount, CashBalance } from "@/hooks/use-finance-data";

// Months are absolute here: year * 12 + 0-based month.

/** Stored dates are calendar days at UTC midnight, so they're read back in UTC. */
export function absMonthOf(iso: string): number {
  const d = new Date(iso);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

/** The month it is for the user, which near midnight isn't always the UTC one. */
export function currentAbsMonth(now = new Date()): number {
  return now.getFullYear() * 12 + now.getMonth();
}

export function latestBalance(account: CashAccount): CashBalance | undefined {
  return [...account.balances].sort((a, b) => b.date.localeCompare(a.date))[0];
}

/** Total cash at the end of a month: each account's last known balance up to then. */
export function cashAt(accounts: CashAccount[], absMonth: number): number {
  return accounts.reduce((total, account) => {
    const known = account.balances.filter((b) => absMonthOf(b.date) <= absMonth);
    return total + (latestBalance({ ...account, balances: known })?.balance ?? 0);
  }, 0);
}

/** What is still owed on installment purchases at the end of a month. That month's installment
 * already counts as one of its expenses, so only the ones after it are pending. A purchase is owed
 * from the month it was entered or its first installment, whichever is earlier. */
export function pendingInstallmentsAt(purchases: CardInstallment[], absMonth: number): number {
  return purchases.reduce((total, ci) => {
    const start = ci.startYear * 12 + ci.startMonth;
    if (absMonth < Math.min(start, absMonthOf(ci.createdAt))) return total;
    const charged = Math.min(Math.max(absMonth - start + 1, 0), ci.installments);
    if (charged === ci.installments) return total;
    // The last installment absorbs the rounding, as in installmentAmountAt.
    return total + ci.totalAmount - Math.floor(ci.totalAmount / ci.installments) * charged;
  }, 0);
}
