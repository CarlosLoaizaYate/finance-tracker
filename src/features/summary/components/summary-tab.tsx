"use client";

import { useMemo, useState } from "react";
import {
  ComposedChart, Area, Bar, Line, PieChart, Pie, Cell,
  BarChart, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, ReferenceLine,
} from "recharts";
import {
  useExpenseItems,
  useExpenseRecords,
  useIncomeSources,
  useCategories,
  useStocks,
  useStockTransactions,
  useStockSales,
  useStockPriceSnapshots,
  useFunds,
  useFixedDepositGroups,
  useUsdwPurchases,
  useBtcPurchases,
  useSolPurchases,
  useBtcSales,
  useSolSales,
  useUsdwSales,
  useCryptoSnapshots,
  useCryptoSettings,
  useCardInstallments,
  useMortgages,
  useGoals,
  useCashAccounts,
  useAddGoal,
  useUpdateGoal,
  useDeleteGoal,
  type Goal,
  type GoalMetric,
  effectiveIncomeAmount,
  installmentAmountAt,
} from "@/hooks/use-finance-data";
import { useDashboardStore } from "@/stores/dashboard-store";
import { MONTHS } from "@/lib/constants";
import { yearsUpTo } from "@/lib/years";
import { fmt, gainPc, formatCopInput, parse } from "@/lib/formatters";
import EditableCell from "@/components/ui/editable-cell";
import Kpi from "@/components/ui/kpi";
import Badge from "@/components/ui/badge";
import Money from "@/components/ui/money";
import { computeSummary as computeCryptoSummary, computeCryptoValueAtMonth, effectiveSellCommission } from "@/features/investments/components/crypto-tab";
import { computeStockPosition } from "@/features/investments/components/stock-transactions-tab";
import { buildFundAccounting, latestFundSnapshot } from "@/features/investments/components/funds-tab";
import { absMonthOf, cashAt, currentAbsMonth, pendingInstallmentsAt } from "../net-worth";
import CashSection from "./cash-section";
import OutlookSection from "./outlook-section";
import { useTranslation } from "@/hooks/use-translation";

export default function SummaryTab() {
  const { t } = useTranslation();
  const { summaryYear: year, setSummaryYear, monthFrom, monthTo, setMonthFrom, setMonthTo } = useDashboardStore();

  const { data: dbItems = [] } = useExpenseItems();
  const { data: dbRecords = [] } = useExpenseRecords(year);
  const { data: incomeSources = [] } = useIncomeSources();
  const { data: categories = [] } = useCategories();
  const { data: cardInstallments = [] } = useCardInstallments();

  // item lookup: id → { catId, excludeFromTotal }
  const itemById = useMemo(
    () => Object.fromEntries(dbItems.map((it) => [it.id, { catId: it.categoryId, excludeFromTotal: it.excludeFromTotal }])),
    [dbItems]
  );

  // gastos: month → itemId → total spent (accumulate, not overwrite)
  const gastos = useMemo(() => {
    const map: Record<number, Record<string, number>> = {};
    dbRecords.forEach((r) => {
      if (!map[r.month]) map[r.month] = {};
      map[r.month][r.itemId] = (map[r.month][r.itemId] ?? 0) + r.realValue;
    });
    return map;
  }, [dbRecords]);

  const getIncTotal = (mi: number) =>
    incomeSources.reduce((s, src) => s + effectiveIncomeAmount(src, mi, year), 0);

  // Range
  const range = useMemo(() => {
    const a: number[] = [];
    for (let i = monthFrom; i <= monthTo; i++) a.push(i);
    return a;
  }, [monthFrom, monthTo]);

  // Computed data: only actual records, no budget fallback
  const rangeData = useMemo(
    () =>
      range.map((mi) => {
        const ingt = getIncTotal(mi);
        const catT: Record<string, number> = {};
        const monthRecs = gastos[mi] ?? {};
        Object.entries(monthRecs).forEach(([itemId, amount]) => {
          const it = itemById[itemId];
          if (it && !it.excludeFromTotal) catT[it.catId] = (catT[it.catId] ?? 0) + amount;
        });
        let gast = Object.values(catT).reduce((s, v) => s + v, 0);
        // No-interest card installments aren't ExpenseRecords, but their
        // monthly share is still real spending — count it in the total, and
        // fold it into its category (when set) for the breakdown too.
        cardInstallments.forEach((ci) => {
          const amt = installmentAmountAt(ci, mi, year);
          if (amt > 0) {
            gast += amt;
            if (ci.categoryId) catT[ci.categoryId] = (catT[ci.categoryId] ?? 0) + amt;
          }
        });
        return { mes: MONTHS[mi], mi, ...catT, ingresos: ingt, gastos: gast, libre: ingt - gast };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [range, gastos, itemById, incomeSources, year, cardInstallments]
  );

  const totals = useMemo(() => {
    const t = { ingresos: 0, gastos: 0, libre: 0 };
    rangeData.forEach((d) => { t.ingresos += d.ingresos; t.gastos += d.gastos; t.libre += d.libre; });
    return t;
  }, [rangeData]);

  // Pie: spending per category across selected range (from actual records only)
  const pieData = useMemo(() => {
    const catTotals: Record<string, number> = {};
    range.forEach((mi) => {
      const monthRecs = gastos[mi] ?? {};
      Object.entries(monthRecs).forEach(([itemId, amount]) => {
        const it = itemById[itemId];
        if (it && !it.excludeFromTotal) catTotals[it.catId] = (catTotals[it.catId] ?? 0) + amount;
      });
      cardInstallments.forEach((ci) => {
        if (!ci.categoryId) return;
        const amt = installmentAmountAt(ci, mi, year);
        if (amt > 0) catTotals[ci.categoryId] = (catTotals[ci.categoryId] ?? 0) + amt;
      });
    });
    return categories
      .map((c) => ({ name: c.name, color: c.color, value: catTotals[c.id] ?? 0 }))
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [range, gastos, itemById, categories, cardInstallments, year]);

  // Income banner: the current month, or the last selected month when looking at a past year.
  // 0-based, same as IncomeHistory.effectiveMonth and the monthFrom/monthTo range.
  const now = new Date();
  const thisYear = now.getFullYear();
  const bannerMonth = year === thisYear ? now.getMonth() : monthTo;
  const currentIncomeTotal = incomeSources.reduce(
    (s, src) => s + effectiveIncomeAmount(src, bannerMonth, year),
    0
  );

  return (
    <>
      <OutlookSection />

      {/* Filters */}
      <div style={{ background: "#fff", borderRadius: 12, padding: "12px 18px", marginBottom: 16, boxShadow: "0 1px 4px #0001",
        display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <label htmlFor="summary-year" style={{ fontSize: 13, fontWeight: 600, color: "#374151" }}>{t("summary.yearLabel")}</label>
          <select id="summary-year" value={year} onChange={(e) => setSummaryYear(+e.target.value)}
            style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid #d1d5db", fontSize: 13 }}>
            {yearsUpTo(thisYear).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <label style={{ fontSize: 13, fontWeight: 600, color: "#374151" }}>{t("summary.from")}</label>
          <select value={monthFrom} onChange={(e) => setMonthFrom(Math.min(+e.target.value, monthTo))}
            style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid #d1d5db", fontSize: 13 }}>
            {MONTHS.map((m, i) => <option key={i} value={i}>{m}</option>)}
          </select>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <label style={{ fontSize: 13, fontWeight: 600, color: "#374151" }}>{t("summary.to")}</label>
          <select value={monthTo} onChange={(e) => setMonthTo(Math.max(+e.target.value, monthFrom))}
            style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid #d1d5db", fontSize: 13 }}>
            {MONTHS.map((m, i) => <option key={i} value={i}>{m}</option>)}
          </select>
        </div>
        <div style={{ marginLeft: "auto", fontSize: 12, color: "#9ca3af" }}>
          {t(range.length === 1 ? "summary.monthSelectedOne" : "summary.monthSelectedOther", { count: range.length })}
        </div>
      </div>

      {/* Income banner */}
      <div style={{ background: "linear-gradient(135deg,#6366f1,#8b5cf6)", borderRadius: 12,
        padding: "14px 20px", marginBottom: 16, color: "#fff", display: "flex", gap: 20, flexWrap: "wrap",
        alignItems: "center" }}>
        {incomeSources.length === 0 ? (
          <span style={{ fontSize: 13, opacity: 0.8 }}>
            {t("summary.noIncomeSources")}
          </span>
        ) : (
          <>
            {incomeSources.map((src) => (
              <div key={src.id}>
                <div style={{ fontSize: 11, opacity: 0.8 }}>{src.name}</div>
                <div style={{ fontSize: 17, fontWeight: 700 }}>
                  {<Money amount={effectiveIncomeAmount(src, bannerMonth, year)} />}
                </div>
              </div>
            ))}
            <div style={{ borderLeft: "1px solid rgba(255,255,255,0.3)", paddingLeft: 20 }}>
              <div style={{ fontSize: 11, opacity: 0.8 }}>{t("summary.totalMonthlyIncome")} · {MONTHS[bannerMonth]} {year}</div>
              <div style={{ fontSize: 20, fontWeight: 800 }}>{<Money amount={currentIncomeTotal} />}</div>
            </div>
          </>
        )}
      </div>

      {/* KPIs */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <Kpi title={t("summary.totalIncome")} value={<Money amount={totals.ingresos} />} color="#6366f1" />
        <Kpi title={t("summary.totalExpenses")} value={<Money amount={totals.gastos} />} color="#ef4444" />
        <Kpi title={t("summary.available")} value={<Money amount={totals.libre} />} color={totals.libre >= 0 ? "#10b981" : "#ef4444"}
          tag={totals.libre >= 0
            ? { bg: "#d1fae5", fg: "#065f46", text: t("summary.positive") }
            : { bg: "#fee2e2", fg: "#991b1b", text: t("summary.deficit") }} />
      </div>

      {/* Charts */}
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
        <div style={{ flex: 2, minWidth: 320, background: "#fff", borderRadius: 12, padding: 16, boxShadow: "0 1px 4px #0001" }}>
          <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 700 }}>{t("summary.monthlySummary")}</h3>
          <ResponsiveContainer width="100%" height={260}>
            <ComposedChart data={rangeData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `${(v / 1e6).toFixed(1)}M`} />
              <Tooltip formatter={(v: any) => fmt(Number(v))} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Area type="monotone" dataKey="ingresos" name={t("summary.income")} fill="#c7d2fe" stroke="#6366f1" />
              <Bar dataKey="gastos" name={t("summary.expenses")} fill="#f87171" radius={[4, 4, 0, 0]} />
              <Line type="monotone" dataKey="libre" name={t("summary.available")} stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div style={{ flex: 1, minWidth: 260, background: "#fff", borderRadius: 12, padding: 16, boxShadow: "0 1px 4px #0001" }}>
          <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 700 }}>{t("summary.byCategory")}</h3>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%"
                outerRadius={80} innerRadius={40} paddingAngle={2}>
                {pieData.map((d, i) => <Cell key={i} fill={d.color} />)}
              </Pie>
              <Tooltip formatter={(v: any) => fmt(Number(v))} />
            </PieChart>
          </ResponsiveContainer>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
            {pieData.map((d) => (
              <span key={d.name} style={{ fontSize: 10, display: "flex", alignItems: "center", gap: 3 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: d.color, display: "inline-block" }} />
                {d.name}
              </span>
            ))}
          </div>
        </div>
      </div>

      <SavingsRateChart rangeData={rangeData} />

      <NetWorthSection />
      <CashSection />
      <GoalsSection />
      <InvestmentsSummarySection />
      <InvestmentChartsSection />

    </>
  );
}

const CDT_COLORS = ["#0891b2", "#059669", "#7c3aed", "#d97706", "#dc2626", "#2563eb", "#db2777"];

/** Net worth = investments (stocks + funds + CDTs + crypto) plus cash, minus the outstanding
 * mortgage balance and pending card installments — the one number that crosses Expenses' sibling tabs (Debts +
 * Investments) instead of living inside either. The historical line reuses the same per-month
 * valuation approach as investments-tab.tsx's own "Portfolio Evolution" chart, applied here to
 * assets and liabilities together. Exposed as a hook (not just a component) so GoalsSection can
 * track a goal against investmentsValue/netWorth without recomputing this from scratch. */
function useNetWorthData() {
  const { data: cashAccounts = [] } = useCashAccounts();
  const { data: cardInstallments = [] } = useCardInstallments();
  const { data: mortgages = [] } = useMortgages();
  const { data: dbStocks = [] } = useStocks();
  const { data: allTxs = [] } = useStockTransactions();
  const { data: allStockSales = [] } = useStockSales();
  const { data: allPriceSnaps = [] } = useStockPriceSnapshots();
  const { data: funds = [] } = useFunds();
  const { data: depositGroups = [] } = useFixedDepositGroups();
  const { data: usdwPurchases = [] } = useUsdwPurchases();
  const { data: btcPurchases = [] } = useBtcPurchases();
  const { data: solPurchases = [] } = useSolPurchases();
  const { data: btcSales = [] } = useBtcSales();
  const { data: solSales = [] } = useSolSales();
  const { data: usdwSales = [] } = useUsdwSales();
  const { data: cryptoSnapshots = [] } = useCryptoSnapshots();

  const txByInv = useMemo(() => {
    const map: Record<string, typeof allTxs> = {};
    allTxs.forEach(tx => { (map[tx.investmentId] ??= []).push(tx); });
    return map;
  }, [allTxs]);
  const stockSalesByInv = useMemo(() => {
    const map: Record<string, typeof allStockSales> = {};
    allStockSales.forEach(s => { (map[s.investmentId] ??= []).push(s); });
    return map;
  }, [allStockSales]);
  const priceSnapByInv = useMemo(() => {
    const map: Record<string, typeof allPriceSnaps> = {};
    allPriceSnaps.forEach(s => { (map[s.investmentId] ??= []).push(s); });
    return map;
  }, [allPriceSnaps]);

  const cryptoSummary = useMemo(
    () => computeCryptoSummary(usdwPurchases, btcPurchases, cryptoSnapshots, solPurchases, btcSales, solSales, usdwSales),
    [usdwPurchases, btcPurchases, cryptoSnapshots, solPurchases, btcSales, solSales, usdwSales]
  );

  const investmentsValue = useMemo(() => {
    let total = 0;
    dbStocks.forEach(inv => {
      const txs = txByInv[inv.id] ?? [];
      if (txs.length === 0) return;
      const { heldShares, costBasisHeld } = computeStockPosition(txs, stockSalesByInv[inv.id] ?? []);
      const latest = (priceSnapByInv[inv.id] ?? []).sort((a, b) => b.year - a.year || b.month - a.month)[0];
      const valueNative = latest ? latest.pricePerShare * heldShares : costBasisHeld;
      total += inv.currency === "USD" ? valueNative * cryptoSummary.usdCopRateNow : valueNative;
    });
    funds.forEach(f => {
      const { totalInvested } = buildFundAccounting(f.baseCapital, f.snapshots);
      total += latestFundSnapshot(f.snapshots)?.currentValue ?? totalInvested;
    });
    depositGroups.forEach(g => {
      const sorted = [...g.cycles].sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
      const lastCycleWithData = [...sorted].reverse().find(c => (c.snapshots ?? []).length > 0);
      const lastSnap = lastCycleWithData
        ? [...(lastCycleWithData.snapshots ?? [])].sort((a, b) => a.year !== b.year ? a.year - b.year : a.month - b.month).at(-1)
        : null;
      const activeCycle = sorted.find(c => c.earnedInterest === null) ?? null;
      const baseCycle = activeCycle ?? sorted.at(-1);
      total += lastSnap ? lastSnap.gain : (baseCycle?.capital ?? sorted.reduce((s, c) => s + c.capitalAdded, 0));
    });
    total += cryptoSummary.usdValueCop + cryptoSummary.btcValueCop + cryptoSummary.solValueCop;
    return total;
  }, [dbStocks, txByInv, stockSalesByInv, priceSnapByInv, funds, depositGroups, cryptoSummary]);

  const mortgageDebt = useMemo(() =>
    mortgages.reduce((s, m) => {
      const principalPaid = m.payments.reduce((ss, p) => ss + p.principalPaid, 0);
      return s + Math.max(m.principal - principalPaid, 0);
    }, 0),
  [mortgages]);

  const cash = cashAt(cashAccounts, currentAbsMonth());
  const cardDebt = pendingInstallmentsAt(cardInstallments, currentAbsMonth());
  const totalAssets = investmentsValue + cash;
  const totalLiabilities = mortgageDebt + cardDebt;
  const netWorth = totalAssets - totalLiabilities;

  const chartData = useMemo(() => {
    const starts: number[] = [];
    mortgages.forEach(m => starts.push(absMonthOf(m.startDate)));
    allTxs.forEach(tx => starts.push(absMonthOf(tx.transactionDate)));
    funds.forEach(f => starts.push(absMonthOf(f.startDate)));
    depositGroups.forEach(g => g.cycles.forEach(c => starts.push(absMonthOf(c.startDate))));
    usdwPurchases.forEach(p => starts.push(absMonthOf(p.date)));
    cashAccounts.forEach(a => a.balances.forEach(b => starts.push(absMonthOf(b.date))));
    if (starts.length === 0) return [];

    const startAbs = Math.min(...starts);
    const endAbs = currentAbsMonth();
    const rows: { mes: string; assets: number; liabilities: number; netWorth: number }[] = [];

    for (let i = startAbs; i <= endAbs; i++) {
      let assets = 0;
      const relevantCryptoSnaps = cryptoSnapshots
        .filter(s => s.year * 12 + (s.month - 1) <= i)
        .sort((a, b) => (b.year * 12 + b.month) - (a.year * 12 + a.month) || b.day - a.day);
      const usdCopRateAtI = relevantCryptoSnaps[0]?.usdCopRate
        ?? [...cryptoSnapshots].sort((a, b) => (a.year * 12 + a.month) - (b.year * 12 + b.month))[0]?.usdCopRate
        ?? 0;
      dbStocks.forEach(inv => {
        const relevantTxs = (txByInv[inv.id] ?? []).filter(tx => absMonthOf(tx.transactionDate) <= i);
        if (relevantTxs.length === 0) return;
        const relevantSales = (stockSalesByInv[inv.id] ?? []).filter(s => absMonthOf(s.saleDate) <= i);
        const { heldShares, costBasisHeld } = computeStockPosition(relevantTxs, relevantSales);
        const relevantSnaps = (priceSnapByInv[inv.id] ?? [])
          .filter(s => s.year * 12 + (s.month - 1) <= i)
          .sort((a, b) => (b.year * 12 + b.month) - (a.year * 12 + a.month));
        const valueNative = relevantSnaps[0] ? relevantSnaps[0].pricePerShare * heldShares : costBasisHeld;
        assets += inv.currency === "USD" ? valueNative * usdCopRateAtI : valueNative;
      });
      funds.forEach(f => {
        if (i < absMonthOf(f.startDate)) return;
        const relevantSnaps = f.snapshots
          .filter(s => s.year * 12 + (s.month - 1) <= i);
        const fundInvested = buildFundAccounting(f.baseCapital, relevantSnaps).totalInvested;
        assets += latestFundSnapshot(relevantSnaps)?.currentValue ?? fundInvested;
      });
      depositGroups.forEach(g => {
        const sortedCycles = [...g.cycles].sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
        const firstCycle = sortedCycles[0];
        if (!firstCycle || i < absMonthOf(firstCycle.startDate)) return;
        let latestVal: number | null = null;
        let latestAbs = -1;
        sortedCycles.forEach(cycle => (cycle.snapshots ?? []).forEach(snap => {
          const snapAbs = snap.year * 12 + (snap.month - 1);
          // >=: they come sorted by day, so the last one of the month wins
          if (snapAbs <= i && snapAbs >= latestAbs) { latestAbs = snapAbs; latestVal = snap.gain; }
        }));
        if (latestVal !== null) { assets += latestVal; return; }
        const baseCycle = sortedCycles.find(c => c.earnedInterest === null) ?? sortedCycles.at(-1);
        assets += baseCycle?.capital ?? sortedCycles.reduce((s, c) => s + c.capitalAdded, 0);
      });
      const { value: cryptoVal } = computeCryptoValueAtMonth(usdwPurchases, btcPurchases, cryptoSnapshots, i, solPurchases, btcSales, solSales, usdwSales);
      assets += cryptoVal;
      assets += cashAt(cashAccounts, i);

      let liabilities = pendingInstallmentsAt(cardInstallments, i);
      mortgages.forEach(m => {
        if (i < absMonthOf(m.startDate)) return;
        const paid = m.payments.filter(p => absMonthOf(p.date) <= i).reduce((s, p) => s + p.principalPaid, 0);
        liabilities += Math.max(m.principal - paid, 0);
      });

      const m = i % 12, y = Math.floor(i / 12);
      rows.push({ mes: `${MONTHS[m]} ${y}`, assets, liabilities, netWorth: assets - liabilities });
    }
    return rows;
  }, [mortgages, dbStocks, txByInv, stockSalesByInv, priceSnapByInv, funds, depositGroups, usdwPurchases, btcPurchases, solPurchases, btcSales, solSales, usdwSales, cryptoSnapshots, allTxs, cashAccounts, cardInstallments]);

  const hasData = mortgages.length > 0 || dbStocks.length > 0 || funds.length > 0 || depositGroups.length > 0
    || usdwPurchases.length > 0 || cashAccounts.length > 0 || cardDebt > 0;

  return { investmentsValue, cash, mortgageDebt, cardDebt, totalAssets, totalLiabilities, netWorth, chartData, hasData };
}

function NetWorthSection() {
  const { t } = useTranslation();
  const { investmentsValue, cash, mortgageDebt, cardDebt, totalAssets, totalLiabilities, netWorth, chartData, hasData } = useNetWorthData();

  if (!hasData) return null;

  return (
    <div style={{ background: "#fff", borderRadius: 12, padding: 16, boxShadow: "0 1px 4px #0001", marginBottom: 16 }}>
      <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 700 }}>{t("summary.netWorthTitle")}</h3>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <Kpi title={t("summary.totalAssets")} value={<Money amount={totalAssets} />} color="#059669"
          sub={cash > 0 ? t("summary.assetsBreakdown", { investments: fmt(investmentsValue), cash: fmt(cash) }) : undefined} />
        <Kpi title={t("summary.totalLiabilities")} value={<Money amount={totalLiabilities} />} color="#dc2626"
          sub={cardDebt > 0 ? t("summary.liabilitiesBreakdown", { mortgage: fmt(mortgageDebt), card: fmt(cardDebt) }) : undefined} />
        <Kpi title={t("summary.netWorth")} value={<Money amount={netWorth} />} color={netWorth >= 0 ? "#6366f1" : "#dc2626"} />
      </div>
      {chartData.length > 1 && (
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `${(Number(v) / 1e6).toFixed(0)}M`} />
            <Tooltip formatter={(v: unknown) => fmt(Number(v))} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Area type="monotone" dataKey="assets" name={t("summary.totalAssets")} fill="#d1fae5" stroke="#059669" />
            <Area type="monotone" dataKey="liabilities" name={t("summary.totalLiabilities")} fill="#fee2e2" stroke="#dc2626" />
            <Line type="monotone" dataKey="netWorth" name={t("summary.netWorth")} stroke="#6366f1" strokeWidth={2} dot={{ r: 2 }} />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

/** Forward-looking goals (savings/net-worth/investment targets with a progress bar), as opposed
 * to everything else on this page which is retrospective. NET_WORTH and INVESTMENTS_VALUE goals
 * track themselves automatically off useNetWorthData(); CUSTOM goals are updated by hand (e.g. a
 * savings target with no dedicated tracker elsewhere in the app). */
function GoalsSection() {
  const { t } = useTranslation();
  const { data: goals = [] } = useGoals();
  const addGoal = useAddGoal();
  const updateGoal = useUpdateGoal();
  const deleteGoal = useDeleteGoal();
  const { investmentsValue, netWorth } = useNetWorthData();
  const [showForm, setShowForm] = useState(false);

  const currentValueFor = (goal: Goal): number => {
    if (goal.metric === "NET_WORTH") return netWorth;
    if (goal.metric === "INVESTMENTS_VALUE") return investmentsValue;
    return goal.currentValue ?? 0;
  };

  return (
    <div style={{ background: "#fff", borderRadius: 12, padding: 16, boxShadow: "0 1px 4px #0001", marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>{t("summary.goalsTitle")}</h3>
        {!showForm && (
          <button onClick={() => setShowForm(true)}
            style={{ padding: "5px 12px", borderRadius: 8, border: "none", cursor: "pointer", background: "#7c3aed", color: "#fff", fontWeight: 600, fontSize: 12 }}>
            {t("summary.addGoal")}
          </button>
        )}
      </div>

      {showForm && (
        <GoalForm
          onSave={async (data) => { await addGoal.mutateAsync(data); setShowForm(false); }}
          onCancel={() => setShowForm(false)}
          loading={addGoal.isPending}
        />
      )}

      {goals.length === 0 ? (
        <div style={{ padding: "16px 0", textAlign: "center", color: "#9ca3af", fontSize: 13 }}>{t("summary.noGoalsYet")}</div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {goals.map(goal => {
            const current = currentValueFor(goal);
            const pct = goal.targetAmount > 0 ? Math.min(100, Math.max(0, (current / goal.targetAmount) * 100)) : 0;
            const reached = current >= goal.targetAmount;
            return (
              <div key={goal.id} style={{ border: "1px solid #e5e7eb", borderRadius: 10, padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                  <div>
                    <span style={{ fontWeight: 700, fontSize: 13, color: "#1f2937" }}>{goal.name}</span>
                    {goal.targetDate && (
                      <span style={{ fontSize: 11, color: "#9ca3af", marginLeft: 8 }}>
                        {t("summary.goalBy")} {new Date(goal.targetDate).toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" })}
                      </span>
                    )}
                  </div>
                  <button onClick={() => deleteGoal.mutate(goal.id)}
                    style={{ background: "none", border: "none", cursor: "pointer", color: "#d1d5db", fontSize: 11 }}>✕</button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4, color: "#6b7280" }}>
                  <span>
                    {goal.metric === "CUSTOM" ? (
                      <EditableCell value={current} edited onChange={v => updateGoal.mutate({ id: goal.id, currentValue: v })} />
                    ) : (
                      <Money amount={current} />
                    )}
                    {" "}{t("summary.goalOf")} <Money amount={goal.targetAmount} />
                  </span>
                  <span style={{ fontWeight: 700, color: reached ? "#059669" : "#6366f1" }}>{pct.toFixed(0)}%</span>
                </div>
                <div style={{ height: 8, borderRadius: 4, background: "#f3f4f6", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${pct}%`, background: reached ? "#059669" : "#6366f1", borderRadius: 4 }} />
                </div>
                <div style={{ fontSize: 10, color: "#9ca3af", marginTop: 4 }}>
                  {goal.metric === "NET_WORTH" ? t("summary.goalMetricNetWorth")
                    : goal.metric === "INVESTMENTS_VALUE" ? t("summary.goalMetricInvestments")
                    : t("summary.goalMetricCustom")}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function GoalForm({ onSave, onCancel, loading }: {
  onSave: (data: { name: string; targetAmount: number; targetDate?: string | null; metric: GoalMetric; currentValue?: number | null }) => void;
  onCancel: () => void;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [metric, setMetric] = useState<GoalMetric>("CUSTOM");
  const [currentValue, setCurrentValue] = useState("");

  function handleSubmit() {
    const amount = parse(targetAmount);
    if (!name.trim() || !amount) return;
    onSave({
      name: name.trim(),
      targetAmount: amount,
      targetDate: targetDate || null,
      metric,
      currentValue: metric === "CUSTOM" ? (parse(currentValue) || 0) : undefined,
    });
  }

  return (
    <div style={{ background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 8, padding: 12, marginBottom: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
        <div>
          <label style={{ fontSize: 11, color: "#6b7280", display: "block" }}>{t("summary.goalNameLabel")}</label>
          <input value={name} onChange={e => setName(e.target.value)} placeholder={t("summary.goalNamePlaceholder")}
            style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #d1d5db", fontSize: 12, boxSizing: "border-box" }} />
        </div>
        <div>
          <label style={{ fontSize: 11, color: "#6b7280", display: "block" }}>{t("summary.goalTargetLabel")}</label>
          <input value={targetAmount} onChange={e => setTargetAmount(formatCopInput(e.target.value))} placeholder="10.000.000"
            style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #d1d5db", fontSize: 12, boxSizing: "border-box" }} />
        </div>
        <div>
          <label style={{ fontSize: 11, color: "#6b7280", display: "block" }}>{t("summary.goalDateLabel")}</label>
          <input type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)}
            style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #d1d5db", fontSize: 12, boxSizing: "border-box" }} />
        </div>
        <div>
          <label style={{ fontSize: 11, color: "#6b7280", display: "block" }}>{t("summary.goalMetricLabel")}</label>
          <select value={metric} onChange={e => setMetric(e.target.value as GoalMetric)}
            style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #d1d5db", fontSize: 12 }}>
            <option value="CUSTOM">{t("summary.goalMetricCustom")}</option>
            <option value="NET_WORTH">{t("summary.goalMetricNetWorth")}</option>
            <option value="INVESTMENTS_VALUE">{t("summary.goalMetricInvestments")}</option>
          </select>
        </div>
      </div>
      {metric === "CUSTOM" && (
        <div style={{ marginBottom: 10, maxWidth: 220 }}>
          <label style={{ fontSize: 11, color: "#6b7280", display: "block" }}>{t("summary.goalStartingValueLabel")}</label>
          <input value={currentValue} onChange={e => setCurrentValue(formatCopInput(e.target.value))} placeholder="0"
            style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #d1d5db", fontSize: 12, boxSizing: "border-box" }} />
        </div>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={handleSubmit} disabled={loading}
          style={{ padding: "6px 14px", borderRadius: 8, border: "none", cursor: "pointer", background: "#7c3aed", color: "#fff", fontWeight: 600, fontSize: 12, opacity: loading ? 0.6 : 1 }}>
          {loading ? t("summary.saving") : t("summary.save")}
        </button>
        <button onClick={onCancel}
          style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #d1d5db", cursor: "pointer", background: "#fff", color: "#374151", fontWeight: 600, fontSize: 12 }}>
          {t("summary.cancel")}
        </button>
      </div>
    </div>
  );
}

function InvestmentsSummarySection() {
  const { t } = useTranslation();
  const { data: dbStocks = [] } = useStocks();
  const { data: allTxs = [] } = useStockTransactions();
  const { data: allStockSales = [] } = useStockSales();
  const { data: allPriceSnaps = [] } = useStockPriceSnapshots();
  const { data: funds = [] } = useFunds();
  const { data: depositGroups = [] } = useFixedDepositGroups();
  const { data: usdwPurchases = [] } = useUsdwPurchases();
  const { data: btcPurchases = [] } = useBtcPurchases();
  const { data: solPurchases = [] } = useSolPurchases();
  const { data: btcSales = [] } = useBtcSales();
  const { data: solSales = [] } = useSolSales();
  const { data: usdwSales = [] } = useUsdwSales();
  const { data: cryptoSnapshots = [] } = useCryptoSnapshots();
  const { data: cryptoSettings } = useCryptoSettings();

  const txByInv = useMemo(() => {
    const map: Record<string, typeof allTxs> = {};
    allTxs.forEach(tx => { (map[tx.investmentId] ??= []).push(tx); });
    return map;
  }, [allTxs]);

  const stockSalesByInv = useMemo(() => {
    const map: Record<string, typeof allStockSales> = {};
    allStockSales.forEach(sale => { (map[sale.investmentId] ??= []).push(sale); });
    return map;
  }, [allStockSales]);

  const priceSnapByInv = useMemo(() => {
    const map: Record<string, typeof allPriceSnaps> = {};
    allPriceSnaps.forEach(s => { (map[s.investmentId] ??= []).push(s); });
    return map;
  }, [allPriceSnaps]);

  // Crypto (USDW + BTC + SOL) — computed first so its usdCopRateNow can convert USD-denominated
  // stocks into COP below, same rate the crypto cards use.
  const cryptoSummary = useMemo(
    () => computeCryptoSummary(usdwPurchases, btcPurchases, cryptoSnapshots, solPurchases, btcSales, solSales, usdwSales),
    [usdwPurchases, btcPurchases, cryptoSnapshots, solPurchases, btcSales, solSales, usdwSales]
  );
  const cryptoInvested = useMemo(
    () => usdwPurchases.reduce((s, p) => s + p.copAmount, 0),
    [usdwPurchases]
  );
  const cryptoCurrentValue = cryptoSummary.usdValueCop + cryptoSummary.btcValueCop + cryptoSummary.solValueCop;
  const cryptoSellCommission = effectiveSellCommission(
    cryptoSettings?.sellCommission ?? 0, cryptoCurrentValue, cryptoSettings?.commissionRate ?? 0.001
  );

  // Stocks — USD-denominated stocks are converted to COP at the latest crypto USD/COP rate so
  // they can be summed alongside COP-native ones.
  const stocksInvested = useMemo(() =>
    dbStocks
      .filter(inv => txByInv[inv.id]?.length)
      .reduce((s, inv) => {
        const cost = computeStockPosition(txByInv[inv.id], stockSalesByInv[inv.id] ?? []).costBasisHeld;
        return s + (inv.currency === "USD" ? cost * cryptoSummary.usdCopRateNow : cost);
      }, 0),
    [dbStocks, txByInv, stockSalesByInv, cryptoSummary]);

  const stocksCurrentValue = useMemo(() => {
    const items = dbStocks.filter(inv => txByInv[inv.id]?.length);
    if (items.length === 0) return null;
    let total = 0;
    let allHavePrice = true;
    for (const inv of items) {
      const { heldShares, costBasisHeld } = computeStockPosition(txByInv[inv.id], stockSalesByInv[inv.id] ?? []);
      const latest = (priceSnapByInv[inv.id] ?? []).sort((a, b) => b.year - a.year || b.month - a.month)[0];
      const valueNative = latest ? latest.pricePerShare * heldShares : costBasisHeld;
      if (!latest) allHavePrice = false;
      total += inv.currency === "USD" ? valueNative * cryptoSummary.usdCopRateNow : valueNative;
    }
    return allHavePrice ? total : null;
  }, [dbStocks, txByInv, stockSalesByInv, priceSnapByInv, cryptoSummary]);

  // Funds
  const fundsInvested = useMemo(() =>
    funds.reduce((s, f) => s + buildFundAccounting(f.baseCapital, f.snapshots).totalInvested, 0),
    [funds]);

  const fundsCurrentValue = useMemo(() => {
    if (funds.length === 0) return null;
    let total = 0;
    for (const f of funds) {
      const latest = latestFundSnapshot(f.snapshots);
      total += latest?.currentValue ?? buildFundAccounting(f.baseCapital, f.snapshots).totalInvested;
    }
    return total;
  }, [funds]);

  // CDTs
  const cdtsInvested = useMemo(() =>
    depositGroups.reduce((s, g) => {
      const sorted = [...g.cycles].sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
      return s + sorted.reduce((t, c) => t + c.capitalAdded, 0);
    }, 0),
    [depositGroups]);

  const cdtsCurrentValue = useMemo(() => {
    if (depositGroups.length === 0) return null;
    let total = 0;
    for (const g of depositGroups) {
      const sorted = [...g.cycles].sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
      const lastCycleWithData = [...sorted].reverse().find(c => (c.snapshots ?? []).length > 0);
      const lastSnap = lastCycleWithData
        ? [...(lastCycleWithData.snapshots ?? [])].sort((a, b) => a.year !== b.year ? a.year - b.year : a.month - b.month).at(-1)
        : null;
      const activeCycle = sorted.find(c => c.earnedInterest === null) ?? null;
      const baseCycle = activeCycle ?? sorted.at(-1);
      total += lastSnap ? lastSnap.gain : (baseCycle?.capital ?? sorted.reduce((s, c) => s + c.capitalAdded, 0));
    }
    return total;
  }, [depositGroups]);

  const stocksSellCommission = useMemo(() =>
    dbStocks
      .filter(inv => txByInv[inv.id]?.length)
      .reduce((s, inv) => s + (inv.currency === "USD" ? inv.sellCommission * cryptoSummary.usdCopRateNow : inv.sellCommission), 0),
    [dbStocks, txByInv, cryptoSummary]);

  const hasCrypto = usdwPurchases.length > 0 || btcPurchases.length > 0 || solPurchases.length > 0;
  const totalInvested = stocksInvested + fundsInvested + cdtsInvested + (hasCrypto ? cryptoInvested : 0);
  const hasStocks = dbStocks.some(inv => txByInv[inv.id]?.length);
  const hasFunds = funds.length > 0;
  const hasCdts = depositGroups.length > 0;

  if (!hasStocks && !hasFunds && !hasCdts && !hasCrypto) return null;

  const rows: { label: string; color: string; invested: number; current: number | null; sellComm?: number }[] = [];
  if (hasStocks) rows.push({ label: t("summary.stocks"), color: "#6366f1", invested: stocksInvested, current: stocksCurrentValue, sellComm: stocksSellCommission });
  if (hasFunds)  rows.push({ label: t("summary.funds"),  color: "#0891b2", invested: fundsInvested,  current: fundsCurrentValue });
  if (hasCdts)   rows.push({ label: t("summary.cdts"),   color: "#059669", invested: cdtsInvested,   current: cdtsCurrentValue });
  if (hasCrypto) rows.push({ label: t("summary.crypto"), color: "#f59e0b", invested: cryptoInvested, current: cryptoCurrentValue, sellComm: cryptoSellCommission });

  const totalCurrent = rows.every(r => r.current !== null)
    ? rows.reduce((s, r) => s + (r.current ?? 0), 0)
    : null;
  const totalGain = totalCurrent !== null ? totalCurrent - totalInvested : null;
  const totalGainPct = totalGain !== null && totalInvested > 0 ? (totalGain / totalInvested) * 100 : null;
  const hasSellComm = rows.some(r => r.sellComm !== undefined);
  const totalSellComm = rows.reduce((s, r) => s + (r.sellComm ?? 0), 0);
  const totalNet = totalGain !== null && hasSellComm ? totalGain - totalSellComm : null;
  const totalNetPct = totalNet !== null && totalInvested > 0 ? (totalNet / totalInvested) * 100 : null;

  return (
    <div style={{ background: "#fff", borderRadius: 12, padding: 16, boxShadow: "0 1px 4px #0001", marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>{t("summary.investments")}</h3>
        <div style={{ display: "flex", gap: 20, fontSize: 12, flexWrap: "wrap" }}>
          <span style={{ color: "#6b7280" }}>
            {t("summary.invested")}: <strong style={{ color: "#6366f1" }}>{<Money amount={totalInvested} />}</strong>
          </span>
          {totalCurrent !== null && (
            <span style={{ color: "#6b7280" }}>
              {t("summary.current")}: <strong style={{ color: "#059669" }}>{<Money amount={totalCurrent} />}</strong>
            </span>
          )}
          {totalGain !== null && totalGainPct !== null && (
            <span style={{ color: "#6b7280" }}>
              {t("summary.gain")}:{" "}
              <strong style={{ color: totalGain >= 0 ? "#059669" : "#dc2626" }}>
                {totalGain >= 0 ? "+" : ""}{<Money amount={totalGain} />} ({totalGainPct >= 0 ? "+" : ""}{totalGainPct.toFixed(2)}%)
              </strong>
            </span>
          )}
          {totalNet !== null && totalNetPct !== null && (
            <span style={{ color: "#6b7280" }}>
              {t("summary.netIfSold")}:{" "}
              <strong style={{ color: totalNet >= 0 ? "#059669" : "#dc2626" }}>
                {totalNet >= 0 ? "+" : ""}{<Money amount={totalNet} />} ({totalNetPct >= 0 ? "+" : ""}{totalNetPct.toFixed(2)}%)
              </strong>
            </span>
          )}
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {rows.map(row => {
          const gain = row.current !== null ? row.current - row.invested : null;
          const gainPct = gain !== null && row.invested > 0 ? (gain / row.invested) * 100 : null;
          const net = gain !== null && row.sellComm !== undefined ? gain - row.sellComm : null;
          const netPct = net !== null && row.invested > 0 ? (net / row.invested) * 100 : null;
          return (
            <div key={row.label} style={{
              flex: 1, minWidth: 160,
              border: `1px solid ${row.color}30`,
              borderTop: `3px solid ${row.color}`,
              borderRadius: 8, padding: "10px 14px",
              background: row.color + "08",
            }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: row.color, marginBottom: 6 }}>{row.label}</div>
              <div style={{ fontSize: 11, color: "#6b7280", marginBottom: 2 }}>
                {t("summary.invested")}: <strong style={{ color: "#374151" }}>{<Money amount={row.invested} />}</strong>
              </div>
              <div style={{ fontSize: 11, color: "#6b7280", marginBottom: 2 }}>
                {t("summary.current")}:{" "}
                <strong style={{ color: row.current !== null ? "#059669" : "#9ca3af" }}>
                  {row.current !== null ? <Money amount={row.current} /> : "—"}
                </strong>
              </div>
              {gain !== null && gainPct !== null && (
                <div style={{ fontSize: 11, marginTop: 4, color: "#6b7280" }}>
                  {t("summary.gain")}:{" "}
                  <strong style={{ color: gain >= 0 ? "#059669" : "#dc2626" }}>
                    {gain >= 0 ? "+" : ""}{<Money amount={gain} />} ({gainPct >= 0 ? "+" : ""}{gainPct.toFixed(2)}%)
                  </strong>
                </div>
              )}
              {net !== null && netPct !== null && (
                <div style={{ fontSize: 11, marginTop: 2, color: "#6b7280" }}>
                  {t("summary.netIfSold")}:{" "}
                  <strong style={{ color: net >= 0 ? "#059669" : "#dc2626" }}>
                    {net >= 0 ? "+" : ""}{<Money amount={net} />} ({netPct >= 0 ? "+" : ""}{netPct.toFixed(2)}%)
                  </strong>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Savings Rate Chart ────────────────────────────────────────────────

interface RangeRow { mes: string; ingresos: number; gastos: number; libre: number }

function SavingsRateChart({ rangeData }: { rangeData: RangeRow[] }) {
  const { t } = useTranslation();
  const data = rangeData
    .filter(d => d.ingresos > 0)
    .map(d => ({
      mes: d.mes,
      rate: Math.round((d.libre / d.ingresos) * 100 * 10) / 10,
    }));

  if (data.length === 0) return null;

  const CustomDot = (props: any) => {
    const { cx, cy, payload } = props;
    const color = payload.rate >= 0 ? "#10b981" : "#ef4444";
    return <circle cx={cx} cy={cy} r={4} fill={color} stroke="#fff" strokeWidth={1.5} />;
  };

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    const v = payload[0].value as number;
    return (
      <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 8, padding: "8px 12px", fontSize: 12 }}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>{label}</div>
        <div style={{ color: v >= 0 ? "#059669" : "#dc2626", fontWeight: 600 }}>
          {v >= 0 ? "+" : ""}{v}{t("summary.percentSaved")}
        </div>
      </div>
    );
  };

  return (
    <div style={{ background: "#fff", borderRadius: 12, padding: 16, boxShadow: "0 1px 4px #0001", marginBottom: 16 }}>
      <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 700 }}>{t("summary.monthlySavingsRate")}</h3>
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={data}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `${v}%`} domain={["auto", "auto"]} />
          <Tooltip content={<CustomTooltip />} />
          <ReferenceLine y={0} stroke="#9ca3af" strokeDasharray="4 4" />
          <Area
            type="monotone" dataKey="rate"
            fill="#d1fae5" stroke="#10b981" strokeWidth={2}
            dot={<CustomDot />}
            activeDot={{ r: 5 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Investment Distribution + Gain Charts ─────────────────────────────

function InvestmentChartsSection() {
  const { t, language } = useTranslation();
  const { data: dbStocks = [] } = useStocks();
  const { data: allTxs = [] } = useStockTransactions();
  const { data: allStockSales = [] } = useStockSales();
  const { data: allPriceSnaps = [] } = useStockPriceSnapshots();
  const { data: funds = [] } = useFunds();
  const { data: depositGroups = [] } = useFixedDepositGroups();
  const { data: usdwPurchases = [] } = useUsdwPurchases();
  const { data: btcPurchases = [] } = useBtcPurchases();
  const { data: solPurchases = [] } = useSolPurchases();
  const { data: btcSales = [] } = useBtcSales();
  const { data: solSales = [] } = useSolSales();
  const { data: usdwSales = [] } = useUsdwSales();
  const { data: cryptoSnapshots = [] } = useCryptoSnapshots();

  const txByInv = useMemo(() => {
    const map: Record<string, typeof allTxs> = {};
    allTxs.forEach(tx => { (map[tx.investmentId] ??= []).push(tx); });
    return map;
  }, [allTxs]);

  const stockSalesByInv = useMemo(() => {
    const map: Record<string, typeof allStockSales> = {};
    allStockSales.forEach(sale => { (map[sale.investmentId] ??= []).push(sale); });
    return map;
  }, [allStockSales]);

  const priceSnapByInv = useMemo(() => {
    const map: Record<string, typeof allPriceSnaps> = {};
    allPriceSnaps.forEach(s => { (map[s.investmentId] ??= []).push(s); });
    return map;
  }, [allPriceSnaps]);

  const rows = useMemo(() => {
    const result: { name: string; color: string; invested: number; current: number | null }[] = [];

    // Computed up front (rather than only inside the crypto block below) so USD-denominated
    // stocks can also be converted to COP at the same rate.
    const cryptoSummary = computeCryptoSummary(usdwPurchases, btcPurchases, cryptoSnapshots, solPurchases, btcSales, solSales, usdwSales);

    const hasStocks = dbStocks.some(inv => txByInv[inv.id]?.length);
    if (hasStocks) {
      let invested = 0, current = 0, allHavePrice = true;
      dbStocks.filter(inv => txByInv[inv.id]?.length).forEach(inv => {
        const { heldShares: shares, costBasisHeld: cost } = computeStockPosition(txByInv[inv.id], stockSalesByInv[inv.id] ?? []);
        const latest = (priceSnapByInv[inv.id] ?? []).sort((a, b) => b.year - a.year || b.month - a.month)[0];
        const fx = inv.currency === "USD" ? cryptoSummary.usdCopRateNow : 1;
        invested += cost * fx;
        if (latest) current += latest.pricePerShare * shares * fx;
        else { allHavePrice = false; current += cost * fx; }
      });
      result.push({ name: t("summary.stocks"), color: "#6366f1", invested, current: allHavePrice ? current : null });
    }

    if (funds.length > 0) {
      const invested = funds.reduce((s, f) => s + buildFundAccounting(f.baseCapital, f.snapshots).totalInvested, 0);
      const current = funds.reduce((s, f) => {
        const latest = latestFundSnapshot(f.snapshots);
        return s + (latest?.currentValue ?? buildFundAccounting(f.baseCapital, f.snapshots).totalInvested);
      }, 0);
      result.push({ name: t("summary.funds"), color: "#0891b2", invested, current });
    }

    if (depositGroups.length > 0) {
      let invested = 0, current = 0;
      depositGroups.forEach(g => {
        const sorted = [...g.cycles].sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
        invested += sorted.reduce((s, c) => s + c.capitalAdded, 0);
        const lastCycleWithData = [...sorted].reverse().find(c => (c.snapshots ?? []).length > 0);
        const lastSnap = lastCycleWithData
          ? [...(lastCycleWithData.snapshots ?? [])].sort((a, b) => a.year !== b.year ? a.year - b.year : a.month - b.month).at(-1)
          : null;
        const activeCycle = sorted.find(c => c.earnedInterest === null) ?? null;
        const baseCycle = activeCycle ?? sorted.at(-1);
        current += lastSnap ? lastSnap.gain : (baseCycle?.capital ?? sorted.reduce((s, c) => s + c.capitalAdded, 0));
      });
      result.push({ name: t("summary.cdts"), color: "#059669", invested, current });
    }

    if (usdwPurchases.length > 0 || btcPurchases.length > 0 || solPurchases.length > 0) {
      const invested = usdwPurchases.reduce((s, p) => s + p.copAmount, 0);
      result.push({ name: t("summary.crypto"), color: "#f59e0b", invested, current: cryptoSummary.usdValueCop + cryptoSummary.btcValueCop + cryptoSummary.solValueCop });
    }

    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbStocks, txByInv, stockSalesByInv, priceSnapByInv, funds, depositGroups, usdwPurchases, btcPurchases, solPurchases, btcSales, solSales, usdwSales, cryptoSnapshots, language]);

  if (rows.length === 0) return null;

  const pieData = rows.map(r => ({ name: r.name, value: r.invested, color: r.color }));

  const barData = rows.map(r => ({
    name: r.name,
    Invested: r.invested,
    "Current Value": r.current ?? r.invested,
    gain: r.current !== null ? r.current - r.invested : null,
    color: r.color,
  }));

  const GainTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    const row = rows.find(r => r.name === label);
    const gain = row?.current !== null && row ? row.current! - row.invested : null;
    const gainPct = gain !== null && row!.invested > 0 ? (gain / row!.invested) * 100 : null;
    return (
      <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 8, padding: "8px 12px", fontSize: 12 }}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>{label}</div>
        {payload.map((p: any) => (
          <div key={p.name} style={{ color: p.color ?? "#374151" }}>
            {p.name}: <strong>{<Money amount={p.value} />}</strong>
          </div>
        ))}
        {gain !== null && gainPct !== null && (
          <div style={{ marginTop: 4, color: gain >= 0 ? "#059669" : "#dc2626", fontWeight: 600 }}>
            {t("summary.gain")}: {gain >= 0 ? "+" : ""}{<Money amount={gain} />} ({gainPct >= 0 ? "+" : ""}{gainPct.toFixed(2)}%)
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
      {/* Pie: allocation */}
      <div style={{ flex: 1, minWidth: 240, background: "#fff", borderRadius: 12, padding: 16, boxShadow: "0 1px 4px #0001" }}>
        <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 700 }}>{t("summary.portfolioAllocation")}</h3>
        <ResponsiveContainer width="100%" height={200}>
          <PieChart>
            <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%"
              outerRadius={75} innerRadius={36} paddingAngle={3}
              labelLine={false}>
              {pieData.map((d, i) => <Cell key={i} fill={d.color} />)}
            </Pie>
            <Tooltip formatter={(v: any) => fmt(Number(v))} />
          </PieChart>
        </ResponsiveContainer>
        <div style={{ display: "flex", justifyContent: "center", gap: 14, flexWrap: "wrap", marginTop: 4 }}>
          {pieData.map(d => (
            <span key={d.name} style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 4 }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: d.color, display: "inline-block" }} />
              <span style={{ color: "#374151", fontWeight: 600 }}>{d.name}</span>
              <span style={{ color: "#9ca3af" }}>{<Money amount={d.value} />}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Bar: invested vs current value */}
      <div style={{ flex: 2, minWidth: 300, background: "#fff", borderRadius: 12, padding: 16, boxShadow: "0 1px 4px #0001" }}>
        <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 700 }}>{t("summary.investedVsCurrentValue")}</h3>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={barData} barCategoryGap="30%">
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `${(v / 1e6).toFixed(1)}M`} />
            <Tooltip content={<GainTooltip />} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="Invested" name={t("summary.invested")} fill="#c7d2fe" radius={[4, 4, 0, 0]} />
            <Bar dataKey="Current Value" name={t("summary.currentValue")} radius={[4, 4, 0, 0]}>
              {barData.map((d, i) => (
                <Cell key={i} fill={d.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
