"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { HttpError } from "@/lib/http-error";

// ── Fetcher helpers ───────────────────────────────────────────────────
async function get<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new HttpError(`GET ${url} failed: ${res.status}`, res.status);
  return res.json();
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new HttpError(`POST ${url} failed: ${res.status}`, res.status);
  return res.json();
}

async function put<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new HttpError(`PUT ${url} failed: ${res.status}`, res.status);
  return res.json();
}

async function patch<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new HttpError(`PATCH ${url} failed: ${res.status}`, res.status);
  return res.json();
}

async function del(url: string): Promise<void> {
  const res = await fetch(url, { method: "DELETE" });
  if (!res.ok) throw new HttpError(`DELETE ${url} failed: ${res.status}`, res.status);
}

// ── Types ─────────────────────────────────────────────────────────────
export interface Category {
  id: string;
  name: string;
  color: string;
  items?: ExpenseItem[];
}

export interface BudgetHistoryEntry {
  id: string;
  amount: number;
  effectiveMonth: number;
  effectiveYear: number;
  itemId: string;
}

export interface ExpenseItem {
  id: string;
  name: string;
  monthlyBudget: number;
  defaultDay: number;
  active: boolean;
  recurring: boolean;
  isImportant: boolean;
  excludeFromTotal: boolean;
  categoryId: string;
  category?: Category;
  budgetHistory?: BudgetHistoryEntry[];
}

export interface IncomeHistoryEntry {
  id: string;
  amount: number;
  effectiveMonth: number;
  effectiveYear: number;
  sourceId: string;
}

export interface IncomeSource {
  id: string;
  name: string;
  recurring: boolean;
  payoutMonths: number[];
  history: IncomeHistoryEntry[];
}

/** Returns the effective amount for a source at the given month/year.
 *
 * `recurring` controls how the *value* behaves: true (e.g. salary) carries its latest entry
 * forward until a newer one changes it; false counts only the exact month/year a history entry
 * was made for, so a true one-off doesn't bleed into every month after it.
 *
 * `payoutMonths`, independent of that, restricts *which calendar months* a source pays out at
 * all — empty means every month; 0-based like `month`/`effectiveMonth` everywhere else in this
 * file, so [5, 11] means "only in June and December, every year, forever" (a twice-yearly
 * bonus), while a raise to its amount still only needs one new history entry, exactly like
 * salary. */
export function effectiveIncomeAmount(source: IncomeSource, month: number, year: number): number {
  if (source.payoutMonths.length > 0 && !source.payoutMonths.includes(month)) return 0;

  if (!source.recurring) {
    return source.history.find((h) => h.effectiveMonth === month && h.effectiveYear === year)?.amount ?? 0;
  }
  const applicable = source.history
    .filter((h) => h.effectiveYear < year || (h.effectiveYear === year && h.effectiveMonth <= month))
    .sort((a, b) => b.effectiveYear - a.effectiveYear || b.effectiveMonth - a.effectiveMonth);
  return applicable[0]?.amount ?? 0;
}

/** Returns the effective budget for an item at the given month/year */
export function effectiveBudget(item: ExpenseItem, month: number, year: number): number {
  const applicable = (item.budgetHistory ?? [])
    .filter((h) => h.effectiveYear < year || (h.effectiveYear === year && h.effectiveMonth <= month))
    .sort((a, b) => b.effectiveYear - a.effectiveYear || b.effectiveMonth - a.effectiveMonth);
  return applicable[0]?.amount ?? item.monthlyBudget;
}

export interface ExpenseRecord {
  id: string;
  day: number;
  month: number;
  year: number;
  realValue: number;
  comment: string;
  paidWithCard: boolean;
  itemId: string;
}

export interface CardInstallment {
  id: string;
  name: string;
  totalAmount: number;
  installments: number;
  startMonth: number;
  startYear: number;
  categoryId: string | null;
  notes: string;
  createdAt: string;
}

export type GoalMetric = "NET_WORTH" | "INVESTMENTS_VALUE" | "CUSTOM";

export interface Goal {
  id: string;
  name: string;
  targetAmount: number;
  targetDate: string | null;
  metric: GoalMetric;
  currentValue: number | null;
  notes: string;
  createdAt: string;
}

export interface CashBalance {
  id: string;
  accountId: string;
  date: string;
  balance: number;
}

export interface CashAccount {
  id: string;
  name: string;
  createdAt: string;
  balances: CashBalance[];
}

/** Which installment number (1-based) applies at month/year, or null if outside the schedule */
export function installmentNumberAt(ci: CardInstallment, month: number, year: number): number | null {
  const idx = (year - ci.startYear) * 12 + (month - ci.startMonth);
  if (idx < 0 || idx >= ci.installments) return null;
  return idx + 1;
}

/** Monthly installment amount — last installment absorbs the rounding remainder */
export function installmentAmountAt(ci: CardInstallment, month: number, year: number): number {
  const n = installmentNumberAt(ci, month, year);
  if (n == null) return 0;
  const base = Math.floor(ci.totalAmount / ci.installments);
  const isLast = n === ci.installments;
  return isLast ? ci.totalAmount - base * (ci.installments - 1) : base;
}

export interface InvestmentType {
  id: string;
  name: string;
}

export interface Stock {
  id: string;
  name: string;
  typeId: string;
  type: InvestmentType;
  color: string;
  createdAt: string;
  currency: "COP" | "USD";
  investedCapital: number;
  sellCommission: number;
  active: boolean;
}

export interface StockTransaction {
  id: string;
  investmentId: string;
  quantity: number;
  priceUnit: number;
  commission: number;
  transactionDate: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  userId: string;
}

export interface StockSale {
  id: string;
  investmentId: string;
  quantity: number;
  priceUnit: number;
  commission: number;
  saleDate: string;
  notes: string;
  createdAt: string;
  userId: string;
}

export interface StockPriceSnapshot {
  id: string;
  investmentId: string;
  month: number;
  year: number;
  pricePerShare: number;
  createdAt: string;
}

// ── Query Hooks ───────────────────────────────────────────────────────

export function useCategories() {
  return useQuery<Category[]>({
    queryKey: ["categories"],
    queryFn: () => get("/api/categories"),
  });
}

export function useExpenseItems() {
  return useQuery<ExpenseItem[]>({
    queryKey: ["expense-items"],
    queryFn: () => get("/api/expense-items?includeBudgetHistory=1"),
  });
}

export function useExpenseRecords(year: number) {
  return useQuery<ExpenseRecord[]>({
    queryKey: ["expense-records", year],
    queryFn: () => get(`/api/expense-records?year=${year}`),
  });
}

export function useExpenseRecordsRange(
  fromMonth: number, fromYear: number,
  toMonth: number, toYear: number,
  options?: { refetchOnMount: "always" },
) {
  return useQuery<ExpenseRecord[]>({
    queryKey: ["expense-records-range", fromMonth, fromYear, toMonth, toYear],
    queryFn: () =>
      get(`/api/expense-records?fromYear=${fromYear}&fromMonth=${fromMonth}&toYear=${toYear}&toMonth=${toMonth}`),
    ...options,
  });
}

export function useCardInstallments() {
  return useQuery<CardInstallment[]>({
    queryKey: ["card-installments"],
    queryFn: () => get("/api/card-installments"),
  });
}

export function useStocks() {
  return useQuery<Stock[]>({
    queryKey: ["stocks"],
    queryFn: () => get("/api/stocks"),
  });
}

export function useInvestmentTypes() {
  return useQuery<InvestmentType[]>({
    queryKey: ["investment-types"],
    queryFn: () => get("/api/investment-types"),
  });
}

export function useGoals() {
  return useQuery<Goal[]>({
    queryKey: ["goals"],
    queryFn: () => get("/api/goals"),
  });
}

export function useAddGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; targetAmount: number; targetDate?: string | null; metric?: GoalMetric; currentValue?: number | null; notes?: string }) =>
      post("/api/goals", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goals"] }),
  });
}

export function useUpdateGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { id: string; name?: string; targetAmount?: number; targetDate?: string | null; metric?: GoalMetric; currentValue?: number | null; notes?: string }) =>
      put("/api/goals", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goals"] }),
  });
}

export function useDeleteGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/goals?id=${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goals"] }),
  });
}

export function useCashAccounts() {
  return useQuery<CashAccount[]>({
    queryKey: ["cash-accounts"],
    queryFn: () => get("/api/cash-accounts"),
  });
}

function useCashMutation<T>(mutationFn: (variables: T) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => qc.invalidateQueries({ queryKey: ["cash-accounts"] }) });
}

export function useAddCashAccount() {
  return useCashMutation((data: { name: string; balance: number; date: string }) => post("/api/cash-accounts", data));
}

export function useSaveCashBalance() {
  return useCashMutation((data: { accountId: string; balance: number; date: string }) => put("/api/cash-accounts", data));
}

export function useDeleteCashAccount() {
  return useCashMutation((id: string) => del(`/api/cash-accounts?id=${id}`));
}

export function useDeleteCashBalance() {
  return useCashMutation((id: string) => del(`/api/cash-accounts?balanceId=${id}`));
}

// ── Mutation Hooks ────────────────────────────────────────────────────

export function useAddExpenseItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; monthlyBudget: number; categoryId: string; isImportant?: boolean; excludeFromTotal?: boolean; defaultDay?: number }) =>
      post("/api/expense-items", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expense-items"] }),
  });
}

export function useRemoveExpenseItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/expense-items?id=${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expense-items"] }),
  });
}

export function useUpdateExpenseItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { id: string; name?: string; categoryId?: string; monthlyBudget?: number; isImportant?: boolean; excludeFromTotal?: boolean; defaultDay?: number }) =>
      put("/api/expense-items", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expense-items"] }),
  });
}

export function useUpsertExpenseRecord() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data:
      | { id: string; day?: number; realValue?: number; comment?: string; itemId?: string; paidWithCard?: boolean }
      | { itemId: string; day: number; month: number; year: number; realValue: number; comment?: string; paidWithCard?: boolean }
    ) => put("/api/expense-records", data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["expense-records"] });
      qc.invalidateQueries({ queryKey: ["expense-records-range"] });
    },
  });
}

export function useImportExpenseRecords() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (records: Omit<ExpenseRecord, "id">[]) =>
      post<{ created: number }>("/api/expense-records/import", { records }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["expense-records"] });
      qc.invalidateQueries({ queryKey: ["expense-records-range"] });
    },
  });
}

export function useAddCardInstallment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      name: string; totalAmount: number; installments: number;
      startMonth: number; startYear: number; categoryId?: string; notes?: string;
    }) => post("/api/card-installments", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["card-installments"] }),
  });
}

export function useDeleteCardInstallment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/card-installments/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["card-installments"] }),
  });
}

export function useAddStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; typeId: string; color: string; currency?: "COP" | "USD"; investedCapital?: number }) =>
      post("/api/stocks", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["stocks"] }),
  });
}

export function useRemoveStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/stocks?id=${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["stocks"] }),
  });
}

export function useUpdateStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { id: string; sellCommission?: number }) =>
      put("/api/stocks", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["stocks"] }),
  });
}

export function useAddInvestmentType() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string }) => post("/api/investment-types", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["investment-types"] }),
  });
}

export function useDeleteInvestmentType() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/investment-types?id=${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["investment-types"] }),
  });
}


export function useSeedData() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => post("/api/seed", {}),
    onSuccess: () => qc.invalidateQueries(),
  });
}

export function useRestoreBackup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (backup: unknown) => post<{ restored: number; skipped: number }>("/api/restore", backup),
    onSuccess: () => qc.invalidateQueries(),
    meta: { ownError: true },
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/categories?id=${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["categories"] }),
  });
}

export function useUpdateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { id: string; name?: string; color?: string }) =>
      put("/api/categories", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["categories"] }),
  });
}

export function useAddCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; color: string }) => post("/api/categories", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["categories"] }),
  });
}

export function useIncomeSources() {
  return useQuery<IncomeSource[]>({
    queryKey: ["income-sources"],
    queryFn: () => get("/api/income-sources"),
  });
}

export function useAddIncomeSource() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; amount: number; effectiveMonth: number; effectiveYear: number; recurring?: boolean; payoutMonths?: number[] }) =>
      post("/api/income-sources", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["income-sources"] }),
  });
}

export function useUpdateIncomeSourceSchedule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { id: string; recurring: boolean; payoutMonths: number[] }) =>
      put("/api/income-sources", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["income-sources"] }),
  });
}

export function useDeleteIncomeSource() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/income-sources?id=${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["income-sources"] }),
  });
}

export function useAddIncomeHistory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { sourceId: string; amount: number; effectiveMonth: number; effectiveYear: number }) =>
      post("/api/income-history", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["income-sources"] }),
  });
}

export function useDeleteExpenseRecord() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/expense-records?id=${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["expense-records"] });
      qc.invalidateQueries({ queryKey: ["expense-records-range"] });
    },
  });
}

export function useInitExpenseMonth() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ month, year }: { month: number; year: number }) =>
      post("/api/expense-records", { month, year }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["expense-records"] });
      qc.invalidateQueries({ queryKey: ["expense-records-range"] });
    },
  });
}

export function useToggleRecurring() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, recurring }: { id: string; recurring: boolean }) =>
      put("/api/expense-items", { id, recurring }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expense-items"] }),
  });
}

export function useToggleImportant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isImportant }: { id: string; isImportant: boolean }) =>
      put("/api/expense-items", { id, isImportant }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expense-items"] }),
  });
}

export function useUpdateItemDefaultDay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, defaultDay }: { id: string; defaultDay: number }) =>
      put("/api/expense-items", { id, defaultDay }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expense-items"] }),
  });
}

export function useAddBudgetHistory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { itemId: string; amount: number; effectiveMonth: number; effectiveYear: number }) =>
      post("/api/budget-history", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expense-items"] }),
  });
}

// ── Stock Transactions Hooks ──────────────────────────────────────────

export function useStockTransactions(investmentId?: string) {
  return useQuery<StockTransaction[]>({
    queryKey: ["stock-transactions", investmentId],
    queryFn: () => {
      const url = investmentId
        ? `/api/stock-transactions?investmentId=${investmentId}`
        : "/api/stock-transactions";
      return get(url);
    },
  });
}

export function useAddStockTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      investmentId: string;
      quantity: number;
      priceUnit: number;
      commission: number;
      transactionDate: string;
      notes?: string;
    }) => post("/api/stock-transactions", data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["stock-transactions"] });
      qc.invalidateQueries({ queryKey: ["investment-metrics"] });
    },
  });
}

export function useDeleteStockTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/stock-transactions/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["stock-transactions"] });
      qc.invalidateQueries({ queryKey: ["investment-metrics"] });
    },
  });
}

export function useStockSales(investmentId?: string) {
  return useQuery<StockSale[]>({
    queryKey: ["stock-sales", investmentId],
    queryFn: () => {
      const url = investmentId
        ? `/api/stock-sales?investmentId=${investmentId}`
        : "/api/stock-sales";
      return get(url);
    },
  });
}

export function useAddStockSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      investmentId: string;
      quantity: number;
      priceUnit: number;
      commission: number;
      saleDate: string;
      notes?: string;
    }) => post("/api/stock-sales", data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["stock-sales"] });
      qc.invalidateQueries({ queryKey: ["investment-metrics"] });
    },
  });
}

export function useDeleteStockSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/stock-sales/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["stock-sales"] });
      qc.invalidateQueries({ queryKey: ["investment-metrics"] });
    },
  });
}

export function useStockPriceSnapshots(investmentId?: string) {
  return useQuery<StockPriceSnapshot[]>({
    queryKey: ["stock-price-snapshots", investmentId ?? "all"],
    queryFn: () => {
      const url = investmentId
        ? `/api/stock-price-snapshots?investmentId=${investmentId}`
        : "/api/stock-price-snapshots";
      return get(url);
    },
  });
}

export function useUpsertStockPriceSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { investmentId: string; month: number; year: number; pricePerShare: number }) =>
      post("/api/stock-price-snapshots", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["stock-price-snapshots"] }),
  });
}

export function useDeleteStockPriceSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/stock-price-snapshots?id=${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["stock-price-snapshots"] }),
  });
}

// ── Funds Hooks ───────────────────────────────────────────────────────

export interface FundSnapshot {
  id: string;
  fundId: string;
  day: number;
  month: number;
  year: number;
  currentValue: number;
  contribution: number;
  withdrawal: number;
  createdAt: string;
}

export interface Fund {
  id: string;
  name: string;
  color: string;
  baseCapital: number;
  startDate: string;
  typeId: string | null;
  type: InvestmentType | null;
  createdAt: string;
  snapshots: FundSnapshot[];
}

export function useFunds() {
  return useQuery<Fund[]>({
    queryKey: ["funds"],
    queryFn: () => get("/api/funds"),
  });
}

export function useAddFund() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; color: string; baseCapital: number; typeId?: string; startDate?: string }) =>
      post("/api/funds", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["funds"] }),
  });
}

export function useDeleteFund() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/funds?id=${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["funds"] }),
  });
}

export function useUpsertFundSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { fundId: string; day: number; month: number; year: number; currentValue: number; contribution: number; withdrawal?: number }) =>
      post("/api/fund-snapshots", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["funds"] }),
  });
}

export function useDeleteFundSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/fund-snapshots?id=${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["funds"] }),
  });
}

// ── Fixed Deposits (CDTs) Hooks ───────────────────────────────────────

export interface FixedDepositSnapshot {
  id: string;
  depositId: string;
  day: number;
  month: number;
  year: number;
  gain: number;
  createdAt: string;
}

export interface FixedDeposit {
  id: string;
  groupId: string;
  capital: number;
  capitalAdded: number;
  interestRate: number;
  term: number;
  termUnit: "DAYS" | "MONTHS";
  startDate: string;
  endDate: string;
  earnedInterest: number | null;
  notes: string;
  createdAt: string;
  snapshots: FixedDepositSnapshot[];
}

export interface FixedDepositGroup {
  id: string;
  name: string;
  entity: string;
  createdAt: string;
  cycles: FixedDeposit[];
}

export function useFixedDepositGroups() {
  return useQuery<FixedDepositGroup[]>({
    queryKey: ["fixed-deposit-groups"],
    queryFn: () => get("/api/fixed-deposit-groups"),
  });
}

export function useAddFixedDepositGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      name: string;
      entity: string;
      capital: number;
      interestRate: number;
      term: number;
      termUnit: "DAYS" | "MONTHS";
      startDate: string;
      endDate: string;
    }) => post("/api/fixed-deposit-groups", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fixed-deposit-groups"] }),
  });
}

export function useDeleteFixedDepositGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/fixed-deposit-groups?id=${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fixed-deposit-groups"] }),
  });
}

export function useAddFixedDepositCycle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      groupId: string;
      capital: number;
      capitalAdded: number;
      interestRate: number;
      term: number;
      termUnit: "DAYS" | "MONTHS";
      startDate: string;
      endDate: string;
      notes?: string;
    }) => post("/api/fixed-deposits", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fixed-deposit-groups"] }),
  });
}

export function useCloseCycle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { id: string; earnedInterest: number | null }) =>
      put("/api/fixed-deposits", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fixed-deposit-groups"] }),
  });
}

export function useUpdateCycleEndDate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { id: string; endDate: string }) =>
      put("/api/fixed-deposits", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fixed-deposit-groups"] }),
  });
}

export function useDeleteFixedDeposit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/fixed-deposits?id=${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fixed-deposit-groups"] }),
  });
}

export function useFixedDepositSnapshots(depositId: string) {
  return useQuery<FixedDepositSnapshot[]>({
    queryKey: ["fixed-deposit-snapshots", depositId],
    queryFn: () => get(`/api/fixed-deposit-snapshots?depositId=${depositId}`),
    enabled: !!depositId,
  });
}

export function useUpsertFixedDepositSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { depositId: string; day: number; month: number; year: number; gain: number }) =>
      put("/api/fixed-deposit-snapshots", data),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["fixed-deposit-snapshots", vars.depositId] });
      qc.invalidateQueries({ queryKey: ["fixed-deposit-groups"] });
    },
  });
}

export function useDeleteFixedDepositSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ depositId, day, month, year }: { depositId: string; day: number; month: number; year: number }) =>
      del(`/api/fixed-deposit-snapshots?depositId=${depositId}&day=${day}&month=${month}&year=${year}`),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["fixed-deposit-snapshots", vars.depositId] });
      qc.invalidateQueries({ queryKey: ["fixed-deposit-groups"] });
    },
  });
}

// ── Crypto (COP -> USDW -> BTC) ─────────────────────────────────────────

export interface UsdwPurchase {
  id: string;
  date: string;
  copAmount: number;
  commissionCop: number;
  usdwAmount: number;
  notes: string;
  createdAt: string;
}

export interface UsdwSale {
  id: string;
  date: string;
  usdwAmount: number;
  commissionCop: number;
  copReceived: number;
  isExpense: boolean;
  notes: string;
  createdAt: string;
}

export interface BtcPurchase {
  id: string;
  date: string;
  usdwAmount: number;
  commissionUsdw: number;
  btcPriceUsdw: number;
  btcAmount: number;
  notes: string;
  createdAt: string;
}

export interface SolPurchase {
  id: string;
  date: string;
  usdwAmount: number;
  commissionUsdw: number;
  solPriceUsdw: number;
  solAmount: number;
  notes: string;
  createdAt: string;
}

export interface BtcSale {
  id: string;
  date: string;
  btcAmount: number;
  commissionUsdw: number;
  btcPriceUsdw: number;
  usdwReceived: number;
  notes: string;
  createdAt: string;
}

export interface SolSale {
  id: string;
  date: string;
  solAmount: number;
  commissionUsdw: number;
  solPriceUsdw: number;
  usdwReceived: number;
  notes: string;
  createdAt: string;
}

export interface CryptoSnapshot {
  id: string;
  day: number;
  month: number;
  year: number;
  usdCopRate: number;
  btcPriceUsd: number;
  solPriceUsd: number;
  usdwBalance: number | null;
  btcBalance: number | null;
  solBalance: number | null;
  createdAt: string;
}

export function useUsdwPurchases() {
  return useQuery<UsdwPurchase[]>({
    queryKey: ["usdw-purchases"],
    queryFn: () => get("/api/usdw-purchases"),
  });
}

export function useAddUsdwPurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { date: string; copAmount: number; commissionCop: number; usdwAmount: number; notes?: string }) =>
      post("/api/usdw-purchases", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["usdw-purchases"] }),
  });
}

export function useUpdateUsdwPurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; date?: string; copAmount?: number; commissionCop?: number; usdwAmount?: number; notes?: string }) =>
      put(`/api/usdw-purchases/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["usdw-purchases"] }),
  });
}

export function useDeleteUsdwPurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/usdw-purchases/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["usdw-purchases"] }),
  });
}

export function useUsdwSales() {
  return useQuery<UsdwSale[]>({
    queryKey: ["usdw-sales"],
    queryFn: () => get("/api/usdw-sales"),
  });
}

export function useAddUsdwSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { date: string; usdwAmount: number; commissionCop: number; copReceived: number; isExpense?: boolean; notes?: string }) =>
      post("/api/usdw-sales", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["usdw-sales"] }),
  });
}

export function useUpdateUsdwSaleIsExpense() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isExpense }: { id: string; isExpense: boolean }) =>
      patch(`/api/usdw-sales/${id}`, { isExpense }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["usdw-sales"] }),
  });
}

export function useUpdateUsdwSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; date?: string; usdwAmount?: number; commissionCop?: number; copReceived?: number; isExpense?: boolean; notes?: string }) =>
      put(`/api/usdw-sales/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["usdw-sales"] }),
  });
}

export function useDeleteUsdwSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/usdw-sales/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["usdw-sales"] }),
  });
}

export function useBtcPurchases() {
  return useQuery<BtcPurchase[]>({
    queryKey: ["btc-purchases"],
    queryFn: () => get("/api/btc-purchases"),
  });
}

export function useAddBtcPurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      date: string;
      usdwAmount: number;
      commissionUsdw: number;
      btcPriceUsdw: number;
      btcAmount: number;
      notes?: string;
    }) => post("/api/btc-purchases", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["btc-purchases"] }),
  });
}

export function useUpdateBtcPurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; date?: string; usdwAmount?: number; commissionUsdw?: number; btcPriceUsdw?: number; btcAmount?: number; notes?: string }) =>
      put(`/api/btc-purchases/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["btc-purchases"] }),
  });
}

export function useDeleteBtcPurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/btc-purchases/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["btc-purchases"] }),
  });
}

export function useSolPurchases() {
  return useQuery<SolPurchase[]>({
    queryKey: ["sol-purchases"],
    queryFn: () => get("/api/sol-purchases"),
  });
}

export function useAddSolPurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      date: string;
      usdwAmount: number;
      commissionUsdw: number;
      solPriceUsdw: number;
      solAmount: number;
      notes?: string;
    }) => post("/api/sol-purchases", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sol-purchases"] }),
  });
}

export function useUpdateSolPurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; date?: string; usdwAmount?: number; commissionUsdw?: number; solPriceUsdw?: number; solAmount?: number; notes?: string }) =>
      put(`/api/sol-purchases/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sol-purchases"] }),
  });
}

export function useDeleteSolPurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/sol-purchases/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sol-purchases"] }),
  });
}

export function useBtcSales() {
  return useQuery<BtcSale[]>({
    queryKey: ["btc-sales"],
    queryFn: () => get("/api/btc-sales"),
  });
}

export function useAddBtcSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      date: string;
      btcAmount: number;
      commissionUsdw: number;
      btcPriceUsdw: number;
      usdwReceived: number;
      notes?: string;
    }) => post("/api/btc-sales", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["btc-sales"] }),
  });
}

export function useUpdateBtcSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; date?: string; btcAmount?: number; commissionUsdw?: number; btcPriceUsdw?: number; usdwReceived?: number; notes?: string }) =>
      put(`/api/btc-sales/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["btc-sales"] }),
  });
}

export function useDeleteBtcSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/btc-sales/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["btc-sales"] }),
  });
}

export function useSolSales() {
  return useQuery<SolSale[]>({
    queryKey: ["sol-sales"],
    queryFn: () => get("/api/sol-sales"),
  });
}

export function useAddSolSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      date: string;
      solAmount: number;
      commissionUsdw: number;
      solPriceUsdw: number;
      usdwReceived: number;
      notes?: string;
    }) => post("/api/sol-sales", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sol-sales"] }),
  });
}

export function useUpdateSolSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; date?: string; solAmount?: number; commissionUsdw?: number; solPriceUsdw?: number; usdwReceived?: number; notes?: string }) =>
      put(`/api/sol-sales/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sol-sales"] }),
  });
}

export function useDeleteSolSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/sol-sales/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sol-sales"] }),
  });
}

export function useFetchLiveCryptoRates() {
  return useMutation({
    mutationFn: () => get<{ btcPriceUsd: number; solPriceUsd: number; usdCopRate: number }>("/api/crypto/live-rates"),
    meta: { ownError: true },
  });
}

export function useCryptoSnapshots() {
  return useQuery<CryptoSnapshot[]>({
    queryKey: ["crypto-snapshots"],
    queryFn: () => get("/api/crypto-snapshots"),
  });
}

export function useUpsertCryptoSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { day: number; month: number; year: number; usdCopRate: number; btcPriceUsd: number; solPriceUsd?: number; usdwBalance?: number | null; btcBalance?: number | null; solBalance?: number | null }) =>
      put("/api/crypto-snapshots", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crypto-snapshots"] }),
  });
}

export function useDeleteCryptoSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ day, month, year }: { day: number; month: number; year: number }) =>
      del(`/api/crypto-snapshots?day=${day}&month=${month}&year=${year}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crypto-snapshots"] }),
  });
}

export function useCryptoSettings() {
  return useQuery<{
    sellCommission: number;
    commissionRate: number;
    usdwSellCommission: number;
    btcSellCommission: number;
    solSellCommission: number;
    btcTargetGrowthPct: number | null;
    solTargetGrowthPct: number | null;
  }>({
    queryKey: ["crypto-settings"],
    queryFn: () => get("/api/crypto-settings"),
  });
}

export function useUpdateCryptoSellCommission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sellCommission: number) => put("/api/crypto-settings", { sellCommission }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crypto-settings"] }),
  });
}

export function useUpdateCryptoCommissionRate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (commissionRate: number) => put("/api/crypto-settings", { commissionRate }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crypto-settings"] }),
  });
}

export function useUpdateUsdwSellCommission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (usdwSellCommission: number) => put("/api/crypto-settings", { usdwSellCommission }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crypto-settings"] }),
  });
}

export function useUpdateBtcSellCommission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (btcSellCommission: number) => put("/api/crypto-settings", { btcSellCommission }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crypto-settings"] }),
  });
}

export function useUpdateSolSellCommission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (solSellCommission: number) => put("/api/crypto-settings", { solSellCommission }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crypto-settings"] }),
  });
}

export function useUpdateBtcTargetGrowthPct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (btcTargetGrowthPct: number | null) => put("/api/crypto-settings", { btcTargetGrowthPct }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crypto-settings"] }),
  });
}

export function useUpdateSolTargetGrowthPct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (solTargetGrowthPct: number | null) => put("/api/crypto-settings", { solTargetGrowthPct }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crypto-settings"] }),
  });
}



// ── Debts: Mortgage ───────────────────────────────────────────────────

export interface MortgagePayment {
  id: string;
  mortgageId: string;
  date: string;
  principalPaid: number;
  interestPaid: number;
  interestCovered: number;
  insurancePaid: number;
  realBalance: number | null;
  realBalanceDate: string | null;
  previousBalance: number | null;
  previousBalanceDate: string | null;
  isExtra: boolean;
  isEstimated: boolean;
  notes: string;
  createdAt: string;
}

export interface Mortgage {
  id: string;
  name: string;
  entity: string;
  principal: number;
  interestRate: number;
  subsidizedRate: number | null;
  subsidyRate: number | null;
  subsidyEndDate: string | null;
  isUvrIndexed: boolean;
  termMonths: number;
  startDate: string;
  notes: string;
  createdAt: string;
  payments: MortgagePayment[];
}

export function useMortgages() {
  return useQuery<Mortgage[]>({
    queryKey: ["mortgages"],
    queryFn: () => get("/api/mortgages"),
  });
}

export function useAddMortgage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      name: string; entity: string; principal: number; interestRate: number;
      subsidizedRate?: number; subsidyRate?: number; subsidyEndDate?: string;
      isUvrIndexed: boolean; termMonths: number; startDate: string; notes?: string;
    }) => post("/api/mortgages", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["mortgages"] }),
  });
}

export function useDeleteMortgage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/mortgages/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["mortgages"] }),
  });
}

export function useMortgagePayments(mortgageId?: string) {
  return useQuery<MortgagePayment[]>({
    queryKey: ["mortgage-payments", mortgageId ?? "all"],
    queryFn: () => {
      const url = mortgageId ? `/api/mortgage-payments?mortgageId=${mortgageId}` : "/api/mortgage-payments";
      return get(url);
    },
  });
}

export function useAddMortgagePayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      mortgageId: string; date: string; principalPaid: number; interestPaid?: number;
      interestCovered?: number; insurancePaid?: number; realBalance?: number; realBalanceDate?: string;
      isExtra?: boolean; isEstimated?: boolean; notes?: string;
    }) => post("/api/mortgage-payments", data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mortgage-payments"] });
      qc.invalidateQueries({ queryKey: ["mortgages"] });
    },
  });
}

export function useUpdateMortgagePayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      id: string; date?: string; principalPaid?: number; interestPaid?: number;
      interestCovered?: number; insurancePaid?: number; realBalance?: number; realBalanceDate?: string;
      previousBalance?: number; previousBalanceDate?: string; isEstimated?: boolean; notes?: string;
    }) => put(`/api/mortgage-payments/${data.id}`, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mortgage-payments"] });
      qc.invalidateQueries({ queryKey: ["mortgages"] });
    },
  });
}

export function useDeleteMortgagePayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/api/mortgage-payments/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mortgage-payments"] });
      qc.invalidateQueries({ queryKey: ["mortgages"] });
    },
  });
}
