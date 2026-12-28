"use client";

import { useState, useMemo } from "react";
import {
  useUsdwPurchases,
  useAddUsdwPurchase,
  useUpdateUsdwPurchase,
  useDeleteUsdwPurchase,
  useUsdwSales,
  useAddUsdwSale,
  useUpdateUsdwSale,
  useUpdateUsdwSaleIsExpense,
  useDeleteUsdwSale,
  useBtcPurchases,
  useAddBtcPurchase,
  useUpdateBtcPurchase,
  useDeleteBtcPurchase,
  useSolPurchases,
  useAddSolPurchase,
  useUpdateSolPurchase,
  useDeleteSolPurchase,
  useBtcSales,
  useAddBtcSale,
  useUpdateBtcSale,
  useDeleteBtcSale,
  useSolSales,
  useAddSolSale,
  useUpdateSolSale,
  useDeleteSolSale,
  useCryptoSnapshots,
  useUpsertCryptoSnapshot,
  useFetchLiveCryptoRates,
  useDeleteCryptoSnapshot,
  useCryptoSettings,
  useUpdateCryptoSellCommission,
  useUpdateCryptoCommissionRate,
  useUpdateUsdwSellCommission,
  useUpdateBtcSellCommission,
  useUpdateSolSellCommission,
  useUpdateBtcTargetGrowthPct,
  useUpdateSolTargetGrowthPct,
  type UsdwPurchase,
  type BtcPurchase,
  type SolPurchase,
  type BtcSale,
  type SolSale,
  type UsdwSale,
  type CryptoSnapshot,
} from "@/hooks/use-finance-data";
import type { ParsedWeniaReceipt } from "@/lib/parse-wenia-receipt";
import EditableCell from "@/components/ui/editable-cell";
import Money from "@/components/ui/money";
import { formatCopInput, parse } from "@/lib/formatters";
import { useTranslation } from "@/hooks/use-translation";

// ── Styles ────────────────────────────────────────────────────────────

const card: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e5e7eb",
  borderRadius: 10,
  padding: "16px 20px",
};

const btn = (color = "#7c3aed"): React.CSSProperties => ({
  padding: "6px 14px",
  background: color,
  color: "#fff",
  border: "none",
  borderRadius: 6,
  cursor: "pointer",
  fontSize: 13,
  fontWeight: 500,
});

const ghost: React.CSSProperties = {
  padding: "6px 14px",
  background: "transparent",
  color: "#6b7280",
  border: "1px solid #d1d5db",
  borderRadius: 6,
  cursor: "pointer",
  fontSize: 13,
};

const input: React.CSSProperties = {
  padding: "7px 10px",
  border: "1px solid #d1d5db",
  borderRadius: 6,
  fontSize: 13,
  width: "100%",
  boxSizing: "border-box",
};

const label: React.CSSProperties = {
  fontSize: 12,
  color: "#6b7280",
  marginBottom: 4,
  display: "block",
  fontWeight: 500,
};

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function todayInput(): string {
  return new Date().toISOString().split("T")[0];
}

/** Days between a "YYYY-MM-DD"-ish date string and today. */
function daysSince(iso: string): number {
  const then = new Date(iso).getTime();
  const now = new Date().setHours(0, 0, 0, 0);
  return Math.floor((now - then) / 86400000);
}

export function compareSnapshots(a: CryptoSnapshot, b: CryptoSnapshot): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

// ── FIFO cost-basis tracking ─────────────────────────────────────────────

interface UsdwLot { usdw: number; rateCop: number }

/** Walks USDW purchases, every crypto exchange that spends USDW (BTC, SOL, ...), and every
 * USDW "receipt" (e.g. proceeds re-entering the pool from a BTC/SOL sale) in chronological
 * order, consuming USDW lots FIFO (oldest purchase first) — the standard "which specific
 * dollars are these" accounting method. Returns what's left (by original purchase rate), the
 * FIFO-attributed peso cost of everything spent (by asset kind, and per individual spend event
 * — the latter lets a caller build per-purchase cost basis for a specific BTC/SOL lot). */
function fifoUsdwLots(
  usdwPurchases: UsdwPurchase[],
  spends: Array<{ id: string; date: string; usdwAmount: number; kind: string }>,
  receipts: Array<{ date: string; usdwAmount: number; copValue: number }> = []
) {
  type Event =
    | { type: "usdw"; date: number; usdwAmount: number; copAmount: number }
    | { type: "spend"; date: number; usdwAmount: number; kind: string; id: string };

  const events: Event[] = [
    ...usdwPurchases.map(p => ({ type: "usdw" as const, date: new Date(p.date).getTime(), usdwAmount: p.usdwAmount, copAmount: p.copAmount })),
    ...receipts.map(r => ({ type: "usdw" as const, date: new Date(r.date).getTime(), usdwAmount: r.usdwAmount, copAmount: r.copValue })),
    ...spends.map(p => ({ type: "spend" as const, date: new Date(p.date).getTime(), usdwAmount: p.usdwAmount, kind: p.kind, id: p.id })),
  ].sort((a, b) => a.date - b.date);

  const lots: UsdwLot[] = [];
  const costBasisByKind: Record<string, number> = {};
  const costByEventId: Record<string, number> = {};

  for (const ev of events) {
    if (ev.type === "usdw") {
      if (ev.usdwAmount > 0) lots.push({ usdw: ev.usdwAmount, rateCop: ev.copAmount / ev.usdwAmount });
    } else {
      let remaining = ev.usdwAmount;
      while (remaining > 1e-9 && lots.length > 0) {
        const lot = lots[0];
        const consumed = Math.min(lot.usdw, remaining);
        const cost = consumed * lot.rateCop;
        costBasisByKind[ev.kind] = (costBasisByKind[ev.kind] ?? 0) + cost;
        costByEventId[ev.id] = (costByEventId[ev.id] ?? 0) + cost;
        lot.usdw -= consumed;
        remaining -= consumed;
        if (lot.usdw <= 1e-9) lots.shift();
      }
    }
  }

  const usdwHeldDerived = lots.reduce((s, l) => s + l.usdw, 0);
  const usdwCostBasisCop = lots.reduce((s, l) => s + l.usdw * l.rateCop, 0);
  return { usdwHeldDerived, usdwCostBasisCop, costBasisByKind, costByEventId };
}

interface AssetLot { amount: number; usdwCost: number; copCost: number }

/** FIFO-matches sales against buy lots of a single crypto asset (oldest units sold first), so a
 * partial sell realizes gain only on the specific units it closes out — not a blend of your
 * whole position. Returns the cost basis of what's left (for unrealized gain) plus the
 * cumulative realized gain/loss from everything already sold. */
function fifoAssetLots(
  buys: Array<{ date: string; amount: number; usdwCost: number; copCost: number }>,
  sells: Array<{ id: string; date: string; amount: number; usdwReceived: number; copReceived: number }>
) {
  type Event =
    | { type: "buy"; date: number; amount: number; usdwCost: number; copCost: number }
    | { type: "sell"; date: number; id: string; amount: number; usdwReceived: number; copReceived: number };

  const events: Event[] = [
    ...buys.map(b => ({ type: "buy" as const, date: new Date(b.date).getTime(), amount: b.amount, usdwCost: b.usdwCost, copCost: b.copCost })),
    ...sells.map(s => ({ type: "sell" as const, date: new Date(s.date).getTime(), id: s.id, amount: s.amount, usdwReceived: s.usdwReceived, copReceived: s.copReceived })),
  ].sort((a, b) => a.date - b.date);

  const lots: AssetLot[] = [];
  let realizedGainUsdw = 0;
  let realizedGainCop = 0;
  let totalUsdwReceived = 0;
  let totalCopReceived = 0;
  const realizedGainUsdwById: Record<string, number> = {};
  const realizedGainCopById: Record<string, number> = {};

  for (const ev of events) {
    if (ev.type === "buy") {
      if (ev.amount > 0) lots.push({ amount: ev.amount, usdwCost: ev.usdwCost, copCost: ev.copCost });
    } else {
      let remaining = ev.amount;
      let costBasisUsdw = 0;
      let costBasisCop = 0;
      while (remaining > 1e-12 && lots.length > 0) {
        const lot = lots[0];
        const consumed = Math.min(lot.amount, remaining);
        const frac = consumed / lot.amount;
        const consumedUsdwCost = lot.usdwCost * frac;
        const consumedCopCost = lot.copCost * frac;
        costBasisUsdw += consumedUsdwCost;
        costBasisCop += consumedCopCost;
        lot.amount -= consumed;
        lot.usdwCost -= consumedUsdwCost;
        lot.copCost -= consumedCopCost;
        remaining -= consumed;
        if (lot.amount <= 1e-12) lots.shift();
      }
      totalUsdwReceived += ev.usdwReceived;
      totalCopReceived += ev.copReceived;
      const gainUsdw = ev.usdwReceived - costBasisUsdw;
      const gainCop = ev.copReceived - costBasisCop;
      realizedGainUsdw += gainUsdw;
      realizedGainCop += gainCop;
      realizedGainUsdwById[ev.id] = gainUsdw;
      realizedGainCopById[ev.id] = gainCop;
    }
  }

  const heldAmount = lots.reduce((s, l) => s + l.amount, 0);
  const costBasisUsdwHeld = lots.reduce((s, l) => s + l.usdwCost, 0);
  const costBasisCopHeld = lots.reduce((s, l) => s + l.copCost, 0);

  return {
    heldAmount, costBasisUsdwHeld, costBasisCopHeld, realizedGainUsdw, realizedGainCop, totalUsdwReceived, totalCopReceived,
    realizedGainUsdwById, realizedGainCopById,
  };
}

/** Best-available USD/COP rate at a given date: the latest snapshot at or before that date,
 * falling back to the earliest one available, or 0 if there are no snapshots at all yet. Used to
 * price USDW proceeds re-entering the pool from a crypto sale at the rate that applied *then*. */
function usdCopRateAt(sortedSnaps: CryptoSnapshot[], dateMs: number): number {
  if (sortedSnaps.length === 0) return 0;
  const priorOrSame = sortedSnaps.filter(s => new Date(s.year, s.month - 1, s.day).getTime() <= dateMs).at(-1);
  return (priorOrSame ?? sortedSnaps[0]).usdCopRate;
}

/** Rolls a manually-recorded balance (USDW, BTC, or SOL) forward by any dated deltas after it —
 * purchases add, sales/spends subtract — so new activity shows up immediately without having to
 * re-enter your real balance every time. Also how staking/interest earned between check-ins
 * surfaces: the override absorbs it, and later purchases/sales just adjust from there. */
function rollForwardBalance(
  balance: number,
  balanceDateMs: number,
  deltas: Array<{ date: string; delta: number }>
): number {
  const after = deltas
    .filter(d => new Date(d.date).getTime() > balanceDateMs)
    .reduce((s, d) => s + d.delta, 0);
  return balance + after;
}

// ── Summary calculations ────────────────────────────────────────────────

export function computeSummary(
  usdwPurchases: UsdwPurchase[],
  btcPurchases: BtcPurchase[],
  snapshots: CryptoSnapshot[],
  solPurchases: SolPurchase[] = [],
  btcSales: BtcSale[] = [],
  solSales: SolSale[] = [],
  usdwSales: UsdwSale[] = []
) {
  const sortedSnaps = [...snapshots].sort(compareSnapshots);
  const latestSnapshot = sortedSnaps.at(-1) ?? null;

  // BTC/SOL sale proceeds re-enter the shared USDW pool as a fresh lot, priced at the USD/COP
  // rate in effect on the day of the sale — you're realizing today's dollars, not carrying the
  // crypto's old cost basis forward into the pool.
  const btcSaleReceipts = btcSales.map(s => ({ date: s.date, usdwAmount: s.usdwReceived, copValue: s.usdwReceived * usdCopRateAt(sortedSnaps, new Date(s.date).getTime()) }));
  const solSaleReceipts = solSales.map(s => ({ date: s.date, usdwAmount: s.usdwReceived, copValue: s.usdwReceived * usdCopRateAt(sortedSnaps, new Date(s.date).getTime()) }));

  // FIFO: the USDW units you still hold are specifically the *last* dollars you bought that
  // haven't been spent yet — not a blend of every purchase you've ever made. BTC, SOL, and a
  // direct USDW sale/spend all draw from the same shared pool, interleaved chronologically.
  // Unlike BTC/SOL, a USDW sale has no re-entry — that money is gone (realized as COP, or spent).
  const spends = [
    ...btcPurchases.map(p => ({ id: p.id, date: p.date, usdwAmount: p.usdwAmount, kind: "btc" })),
    ...solPurchases.map(p => ({ id: p.id, date: p.date, usdwAmount: p.usdwAmount, kind: "sol" })),
    ...usdwSales.map(s => ({ id: s.id, date: s.date, usdwAmount: s.usdwAmount, kind: "usdw-sale" })),
  ];
  const { usdwHeldDerived, usdwCostBasisCop, costByEventId } = fifoUsdwLots(
    usdwPurchases, spends, [...btcSaleReceipts, ...solSaleReceipts]
  );
  // Realized gain from USDW sold/spent directly: proceeds minus the FIFO peso cost of the
  // specific dollars that left the pool for each sale.
  const usdwRealizedGainCopById: Record<string, number> = {};
  usdwSales.forEach(sale => { usdwRealizedGainCopById[sale.id] = sale.copReceived - (costByEventId[sale.id] ?? 0); });
  // A sale marked as an expense (e.g. a subscription paid directly in USDW) is consumption, not a
  // trade — it's excluded here so it doesn't show up as a "realized loss" on your investment.
  const usdwRealizedGainCop = usdwSales.filter(s => !s.isExpense).reduce((s, sale) => s + (usdwRealizedGainCopById[sale.id] ?? 0), 0);
  const usdwTotalSoldCop = usdwSales.filter(s => !s.isExpense).reduce((s, sale) => s + sale.copReceived, 0);
  // Average rate of the USDW you currently hold (FIFO cost ÷ units held).
  const avgHeldRate = usdwHeldDerived > 0 ? usdwCostBasisCop / usdwHeldDerived : 0;

  // Per-asset FIFO: which specific BTC/SOL units a sale closes out, so the cost basis (and
  // "growth since purchase") of what you still hold excludes anything already sold, and every
  // sale realizes gain only against the lots it actually consumes.
  const btcFifo = fifoAssetLots(
    btcPurchases.map(p => ({ date: p.date, amount: p.btcAmount, usdwCost: p.usdwAmount, copCost: costByEventId[p.id] ?? 0 })),
    btcSales.map(s => ({ id: s.id, date: s.date, amount: s.btcAmount, usdwReceived: s.usdwReceived, copReceived: s.usdwReceived * usdCopRateAt(sortedSnaps, new Date(s.date).getTime()) }))
  );
  const solFifo = fifoAssetLots(
    solPurchases.map(p => ({ date: p.date, amount: p.solAmount, usdwCost: p.usdwAmount, copCost: costByEventId[p.id] ?? 0 })),
    solSales.map(s => ({ id: s.id, date: s.date, amount: s.solAmount, usdwReceived: s.usdwReceived, copReceived: s.usdwReceived * usdCopRateAt(sortedSnaps, new Date(s.date).getTime()) }))
  );

  // If you've manually recorded your actual USDW balance (e.g. to reflect interest earned), use
  // that as the base and roll it forward by any purchases/exchanges/sales made since that date —
  // so new activity shows up immediately, and you only need to re-enter your real balance monthly.
  const hasUsdwBalanceOverride = latestSnapshot?.usdwBalance != null;
  const usdwDeltas = [
    ...usdwPurchases.map(p => ({ date: p.date, delta: p.usdwAmount })),
    ...btcPurchases.map(p => ({ date: p.date, delta: -p.usdwAmount })),
    ...solPurchases.map(p => ({ date: p.date, delta: -p.usdwAmount })),
    ...btcSales.map(s => ({ date: s.date, delta: s.usdwReceived })),
    ...solSales.map(s => ({ date: s.date, delta: s.usdwReceived })),
    ...usdwSales.map(s => ({ date: s.date, delta: -s.usdwAmount })),
  ];
  const usdwHeld = latestSnapshot?.usdwBalance != null
    ? rollForwardBalance(
        latestSnapshot.usdwBalance,
        new Date(latestSnapshot.year, latestSnapshot.month - 1, latestSnapshot.day).getTime(),
        usdwDeltas
      )
    : usdwHeldDerived;

  // Same override mechanism as USDW above, so staking rewards / anything not recorded as an
  // explicit buy still shows up once you check in your wallet's real balance.
  const hasBtcBalanceOverride = latestSnapshot?.btcBalance != null;
  const btcDeltas = [
    ...btcPurchases.map(p => ({ date: p.date, delta: p.btcAmount })),
    ...btcSales.map(s => ({ date: s.date, delta: -s.btcAmount })),
  ];
  const btcHeld = latestSnapshot?.btcBalance != null
    ? rollForwardBalance(
        latestSnapshot.btcBalance,
        new Date(latestSnapshot.year, latestSnapshot.month - 1, latestSnapshot.day).getTime(),
        btcDeltas
      )
    : btcFifo.heldAmount;

  const hasSolBalanceOverride = latestSnapshot?.solBalance != null;
  const solDeltas = [
    ...solPurchases.map(p => ({ date: p.date, delta: p.solAmount })),
    ...solSales.map(s => ({ date: s.date, delta: -s.solAmount })),
  ];
  const solHeld = latestSnapshot?.solBalance != null
    ? rollForwardBalance(
        latestSnapshot.solBalance,
        new Date(latestSnapshot.year, latestSnapshot.month - 1, latestSnapshot.day).getTime(),
        solDeltas
      )
    : solFifo.heldAmount;

  const usdCopRateNow = latestSnapshot?.usdCopRate ?? avgHeldRate;
  const usdGrowthPct = avgHeldRate > 0 ? ((usdCopRateNow / avgHeldRate) - 1) * 100 : 0;
  // Peso value gained/lost purely from the exchange rate moving, on the dollars you actually paid
  // for (excludes interest units — those are counted separately in usdwGainCop below).
  const usdwFxEffectCop = usdwHeldDerived * (usdCopRateNow - avgHeldRate);
  const usdValueCop = usdwHeld * usdCopRateNow;

  // Gain in USD: dollars earned as interest (1 USDW ≈ 1 USD by design) — excludes any peso effect.
  const usdwGainUsd = usdwHeld - usdwHeldDerived;
  // Gain in COP: your *real* peso profit — current value at the latest registered rate minus what
  // you actually paid in pesos for the units you hold. This is usdwFxEffectCop (currency movement
  // on your principal) + the interest units valued at today's rate — which is why it isn't just
  // usdwGainUsd × rate.
  const usdwGainCop = usdValueCop - usdwCostBasisCop;

  // Average price you actually paid per BTC (in USDW) for the units you STILL hold (post-sales),
  // so you can compare it to the current price.
  const avgBtcBuyPriceUsdw = btcFifo.heldAmount > 0 ? btcFifo.costBasisUsdwHeld / btcFifo.heldAmount : 0;
  const btcPriceUsdNow = latestSnapshot?.btcPriceUsd ?? avgBtcBuyPriceUsdw;
  const btcValueUsd = btcHeld * btcPriceUsdNow;
  const btcGrowthPct = btcFifo.costBasisUsdwHeld > 0 ? ((btcValueUsd / btcFifo.costBasisUsdwHeld) - 1) * 100 : 0;
  const btcValueCop = btcValueUsd * usdCopRateNow;
  // Gain in USD: BTC price appreciation at the latest registered price, vs. the USDW cost basis of
  // the units you still hold (open position only — closed trades are in btcRealizedGain* instead).
  const btcGainUsd = btcValueUsd - btcFifo.costBasisUsdwHeld;
  // Gain in COP: real peso profit on your open position — current value at the latest rate minus
  // the FIFO peso cost of the specific USDW lots spent on the BTC you still hold.
  const btcGainCop = btcValueCop - btcFifo.costBasisCopHeld;

  // Same math as BTC above, for SOL.
  const avgSolBuyPriceUsdw = solFifo.heldAmount > 0 ? solFifo.costBasisUsdwHeld / solFifo.heldAmount : 0;
  // solPriceUsd defaults to 0 on snapshots saved before a SOL price was ever entered — treat that
  // the same as "not set" (unlike BTC's price, which was always a required, real value).
  const solPriceUsdNow = latestSnapshot?.solPriceUsd ? latestSnapshot.solPriceUsd : avgSolBuyPriceUsdw;
  const solValueUsd = solHeld * solPriceUsdNow;
  const solGrowthPct = solFifo.costBasisUsdwHeld > 0 ? ((solValueUsd / solFifo.costBasisUsdwHeld) - 1) * 100 : 0;
  const solValueCop = solValueUsd * usdCopRateNow;
  const solGainUsd = solValueUsd - solFifo.costBasisUsdwHeld;
  const solGainCop = solValueCop - solFifo.costBasisCopHeld;
  // Same idea as usdwGainUsd above: the SOL units your real (verified) balance has beyond what
  // FIFO purchases/sales predict — i.e. staking rewards, isolated from price appreciation.
  const solStakingYieldSol = solHeld - solFifo.heldAmount;
  const solStakingYieldUsd = solStakingYieldSol * solPriceUsdNow;
  const solStakingYieldCop = solStakingYieldUsd * usdCopRateNow;

  return {
    usdwHeld,
    usdwHeldDerived,
    hasUsdwBalanceOverride,
    usdwCostBasisCop,
    usdwGainUsd,
    usdwGainCop,
    usdwRealizedGainCop,
    usdwTotalSoldCop,
    usdwRealizedGainCopById,
    avgHeldRate,
    usdCopRateNow,
    usdGrowthPct,
    usdwFxEffectCop,
    usdValueCop,
    btcHeld,
    hasBtcBalanceOverride,
    btcCostUsdw: btcFifo.costBasisUsdwHeld,
    btcCostBasisCop: btcFifo.costBasisCopHeld,
    avgBtcBuyPriceUsdw,
    btcPriceUsdNow,
    btcValueUsd,
    btcValueCop,
    btcGrowthPct,
    btcGainUsd,
    btcGainCop,
    btcRealizedGainUsdw: btcFifo.realizedGainUsdw,
    btcRealizedGainCop: btcFifo.realizedGainCop,
    btcTotalSoldUsdwReceived: btcFifo.totalUsdwReceived,
    btcRealizedGainCopById: btcFifo.realizedGainCopById,
    solHeld,
    solHeldDerived: solFifo.heldAmount,
    hasSolBalanceOverride,
    solStakingYieldSol,
    solStakingYieldUsd,
    solStakingYieldCop,
    solCostUsdw: solFifo.costBasisUsdwHeld,
    solCostBasisCop: solFifo.costBasisCopHeld,
    avgSolBuyPriceUsdw,
    solPriceUsdNow,
    solValueUsd,
    solValueCop,
    solGrowthPct,
    solGainUsd,
    solGainCop,
    solRealizedGainUsdw: solFifo.realizedGainUsdw,
    solRealizedGainCop: solFifo.realizedGainCop,
    solTotalSoldUsdwReceived: solFifo.totalUsdwReceived,
    solRealizedGainCopById: solFifo.realizedGainCopById,
    latestSnapshot,
  };
}

/** Portfolio-chart helper: invested COP + current COP value of the crypto position as of a given
 * absolute month (year*12 + monthIndex), using only purchases/sales/snapshots up to that month. */
export function computeCryptoValueAtMonth(
  usdwPurchases: UsdwPurchase[],
  btcPurchases: BtcPurchase[],
  snapshots: CryptoSnapshot[],
  monthAbs: number,
  solPurchases: SolPurchase[] = [],
  btcSales: BtcSale[] = [],
  solSales: SolSale[] = [],
  usdwSales: UsdwSale[] = []
): { invested: number; value: number; usdwValue: number; btcValue: number; solValue: number } {
  const withinMonth = (d: string) => {
    const dt = new Date(d);
    return dt.getUTCFullYear() * 12 + dt.getUTCMonth() <= monthAbs;
  };
  const relevantUsdw = usdwPurchases.filter(p => withinMonth(p.date));
  const relevantBtc = btcPurchases.filter(p => withinMonth(p.date));
  const relevantSol = solPurchases.filter(p => withinMonth(p.date));
  const relevantBtcSales = btcSales.filter(s => withinMonth(s.date));
  const relevantSolSales = solSales.filter(s => withinMonth(s.date));
  const relevantUsdwSales = usdwSales.filter(s => withinMonth(s.date));

  const invested = relevantUsdw.reduce((s, p) => s + p.copAmount, 0);

  const relevantSnaps = snapshots
    .filter(s => s.year * 12 + (s.month - 1) <= monthAbs)
    .sort(compareSnapshots);
  const latest = relevantSnaps.at(-1) ?? null;

  const btcSaleReceipts = relevantBtcSales.map(s => ({ date: s.date, usdwAmount: s.usdwReceived, copValue: s.usdwReceived * usdCopRateAt(relevantSnaps, new Date(s.date).getTime()) }));
  const solSaleReceipts = relevantSolSales.map(s => ({ date: s.date, usdwAmount: s.usdwReceived, copValue: s.usdwReceived * usdCopRateAt(relevantSnaps, new Date(s.date).getTime()) }));
  const relevantSpends = [
    ...relevantBtc.map(p => ({ id: p.id, date: p.date, usdwAmount: p.usdwAmount, kind: "btc" })),
    ...relevantSol.map(p => ({ id: p.id, date: p.date, usdwAmount: p.usdwAmount, kind: "sol" })),
    ...relevantUsdwSales.map(s => ({ id: s.id, date: s.date, usdwAmount: s.usdwAmount, kind: "usdw-sale" })),
  ];
  const { usdwHeldDerived, usdwCostBasisCop, costByEventId } = fifoUsdwLots(
    relevantUsdw, relevantSpends, [...btcSaleReceipts, ...solSaleReceipts]
  );
  const avgHeldRate = usdwHeldDerived > 0 ? usdwCostBasisCop / usdwHeldDerived : 0;

  const btcFifo = fifoAssetLots(
    relevantBtc.map(p => ({ date: p.date, amount: p.btcAmount, usdwCost: p.usdwAmount, copCost: costByEventId[p.id] ?? 0 })),
    relevantBtcSales.map(s => ({ id: s.id, date: s.date, amount: s.btcAmount, usdwReceived: s.usdwReceived, copReceived: s.usdwReceived * usdCopRateAt(relevantSnaps, new Date(s.date).getTime()) }))
  );
  const solFifo = fifoAssetLots(
    relevantSol.map(p => ({ date: p.date, amount: p.solAmount, usdwCost: p.usdwAmount, copCost: costByEventId[p.id] ?? 0 })),
    relevantSolSales.map(s => ({ id: s.id, date: s.date, amount: s.solAmount, usdwReceived: s.usdwReceived, copReceived: s.usdwReceived * usdCopRateAt(relevantSnaps, new Date(s.date).getTime()) }))
  );

  const usdwDeltas = [
    ...relevantUsdw.map(p => ({ date: p.date, delta: p.usdwAmount })),
    ...relevantBtc.map(p => ({ date: p.date, delta: -p.usdwAmount })),
    ...relevantSol.map(p => ({ date: p.date, delta: -p.usdwAmount })),
    ...relevantBtcSales.map(s => ({ date: s.date, delta: s.usdwReceived })),
    ...relevantSolSales.map(s => ({ date: s.date, delta: s.usdwReceived })),
    ...relevantUsdwSales.map(s => ({ date: s.date, delta: -s.usdwAmount })),
  ];
  const usdwHeld = latest?.usdwBalance != null
    ? rollForwardBalance(
        latest.usdwBalance,
        new Date(latest.year, latest.month - 1, latest.day).getTime(),
        usdwDeltas
      )
    : usdwHeldDerived;

  const btcDeltas = [
    ...relevantBtc.map(p => ({ date: p.date, delta: p.btcAmount })),
    ...relevantBtcSales.map(s => ({ date: s.date, delta: -s.btcAmount })),
  ];
  const btcHeld = latest?.btcBalance != null
    ? rollForwardBalance(latest.btcBalance, new Date(latest.year, latest.month - 1, latest.day).getTime(), btcDeltas)
    : btcFifo.heldAmount;

  const solDeltas = [
    ...relevantSol.map(p => ({ date: p.date, delta: p.solAmount })),
    ...relevantSolSales.map(s => ({ date: s.date, delta: -s.solAmount })),
  ];
  const solHeld = latest?.solBalance != null
    ? rollForwardBalance(latest.solBalance, new Date(latest.year, latest.month - 1, latest.day).getTime(), solDeltas)
    : solFifo.heldAmount;

  const usdwValue = latest ? usdwHeld * latest.usdCopRate : usdwHeld * avgHeldRate;
  const btcValue = latest && latest.btcPriceUsd > 0
    ? btcHeld * latest.btcPriceUsd * latest.usdCopRate
    : btcFifo.costBasisCopHeld;
  // Same "0 means not set" fallback as solPriceUsdNow above.
  const solValue = latest && latest.solPriceUsd > 0
    ? solHeld * latest.solPriceUsd * latest.usdCopRate
    : solFifo.costBasisCopHeld;
  return { invested, value: usdwValue + btcValue + solValue, usdwValue, btcValue, solValue };
}

/** Sell commission to use: the explicit override if one was ever saved (> 0),
 * otherwise the default 0.1%-style rate applied to the position's current value. */
export function effectiveSellCommission(storedSellCommission: number, currentValue: number, commissionRate: number): number {
  return storedSellCommission > 0 ? storedSellCommission : Math.round(currentValue * commissionRate);
}

// ── Main tab ──────────────────────────────────────────────────────────

export default function CryptoTab() {
  const { t } = useTranslation();
  const { data: usdwPurchases = [] } = useUsdwPurchases();
  const { data: usdwSales = [] } = useUsdwSales();
  const { data: btcPurchases = [] } = useBtcPurchases();
  const { data: solPurchases = [] } = useSolPurchases();
  const { data: btcSales = [] } = useBtcSales();
  const { data: solSales = [] } = useSolSales();
  const { data: snapshots = [] } = useCryptoSnapshots();
  const { data: settings } = useCryptoSettings();

  const addUsdwMut = useAddUsdwPurchase();
  const updateUsdwMut = useUpdateUsdwPurchase();
  const deleteUsdwMut = useDeleteUsdwPurchase();
  const addUsdwSaleMut = useAddUsdwSale();
  const updateUsdwSaleMut = useUpdateUsdwSale();
  const updateUsdwSaleIsExpenseMut = useUpdateUsdwSaleIsExpense();
  const deleteUsdwSaleMut = useDeleteUsdwSale();
  const addBtcMut = useAddBtcPurchase();
  const updateBtcMut = useUpdateBtcPurchase();
  const deleteBtcMut = useDeleteBtcPurchase();
  const addSolMut = useAddSolPurchase();
  const updateSolMut = useUpdateSolPurchase();
  const deleteSolMut = useDeleteSolPurchase();
  const addBtcSaleMut = useAddBtcSale();
  const updateBtcSaleMut = useUpdateBtcSale();
  const deleteBtcSaleMut = useDeleteBtcSale();
  const addSolSaleMut = useAddSolSale();
  const updateSolSaleMut = useUpdateSolSale();
  const deleteSolSaleMut = useDeleteSolSale();
  const upsertSnapMut = useUpsertCryptoSnapshot();
  const deleteSnapMut = useDeleteCryptoSnapshot();
  const updateSellCommMut = useUpdateCryptoSellCommission();
  const updateRateMut = useUpdateCryptoCommissionRate();
  const updateUsdwSellCommMut = useUpdateUsdwSellCommission();
  const updateBtcSellCommMut = useUpdateBtcSellCommission();
  const updateSolSellCommMut = useUpdateSolSellCommission();
  const updateBtcTargetMut = useUpdateBtcTargetGrowthPct();
  const updateSolTargetMut = useUpdateSolTargetGrowthPct();

  const summary = useMemo(
    () => computeSummary(usdwPurchases, btcPurchases, snapshots, solPurchases, btcSales, solSales, usdwSales),
    [usdwPurchases, btcPurchases, snapshots, solPurchases, btcSales, solSales, usdwSales]
  );

  const commissionRate = settings?.commissionRate ?? 0.001;
  const totalInvested = useMemo(() => usdwPurchases.reduce((s, p) => s + p.copAmount, 0), [usdwPurchases]);
  const totalCurrentValue = summary.usdValueCop + summary.btcValueCop + summary.solValueCop;
  // Same total, in dollars: USDW is ~1:1 with USD by design, BTC/SOL already have a USD value.
  const totalCurrentValueUsd = summary.usdwHeld + summary.btcValueUsd + summary.solValueUsd;
  const sellCommission = effectiveSellCommission(settings?.sellCommission ?? 0, totalCurrentValue, commissionRate);
  const totalGain = totalCurrentValue - totalInvested;
  const totalGainPct = totalInvested > 0 ? (totalGain / totalInvested) * 100 : 0;
  const netIfSold = totalGain - sellCommission;
  const netIfSoldPct = totalInvested > 0 ? (netIfSold / totalInvested) * 100 : 0;

  // Per-asset "net if sold" — the same idea as the global one above, but applied to each
  // position's own current value, so each card shows what you'd actually walk away with after
  // the sell commission (vs. the raw unrealized gain, which ignores that cost). Each one can be
  // overridden manually (e.g. a known flat fee), same as the global sell commission above.
  const usdwSellCommission = effectiveSellCommission(settings?.usdwSellCommission ?? 0, summary.usdValueCop, commissionRate);
  const usdwNetIfSoldCop = summary.usdwGainCop - usdwSellCommission;
  const usdwNetIfSoldPct = summary.usdwCostBasisCop > 0 ? (usdwNetIfSoldCop / summary.usdwCostBasisCop) * 100 : 0;
  // Same commission, converted to USDW at the current rate (it's stored/edited in COP).
  const usdwSellCommissionUsd = summary.usdCopRateNow > 0 ? usdwSellCommission / summary.usdCopRateNow : 0;
  const usdwNetIfSoldUsd = summary.usdwGainUsd - usdwSellCommissionUsd;
  const usdwNetIfSoldUsdPct = summary.usdwHeldDerived > 0 ? (usdwNetIfSoldUsd / summary.usdwHeldDerived) * 100 : 0;

  const btcSellCommission = effectiveSellCommission(settings?.btcSellCommission ?? 0, summary.btcValueCop, commissionRate);
  const btcNetIfSoldCop = summary.btcGainCop - btcSellCommission;
  const btcNetIfSoldPct = summary.btcCostBasisCop > 0 ? (btcNetIfSoldCop / summary.btcCostBasisCop) * 100 : 0;
  const btcSellCommissionUsd = summary.usdCopRateNow > 0 ? btcSellCommission / summary.usdCopRateNow : 0;
  const btcNetIfSoldUsd = summary.btcGainUsd - btcSellCommissionUsd;
  const btcNetIfSoldUsdPct = summary.btcCostUsdw > 0 ? (btcNetIfSoldUsd / summary.btcCostUsdw) * 100 : 0;

  const solSellCommission = effectiveSellCommission(settings?.solSellCommission ?? 0, summary.solValueCop, commissionRate);
  const solNetIfSoldCop = summary.solGainCop - solSellCommission;
  const solNetIfSoldPct = summary.solCostBasisCop > 0 ? (solNetIfSoldCop / summary.solCostBasisCop) * 100 : 0;
  const solSellCommissionUsd = summary.usdCopRateNow > 0 ? solSellCommission / summary.usdCopRateNow : 0;
  const solNetIfSoldUsd = summary.solGainUsd - solSellCommissionUsd;
  const solNetIfSoldUsdPct = summary.solCostUsdw > 0 ? (solNetIfSoldUsd / summary.solCostUsdw) * 100 : 0;

  const latestSnapIso = summary.latestSnapshot
    ? `${summary.latestSnapshot.year}-${String(summary.latestSnapshot.month).padStart(2, "0")}-${String(summary.latestSnapshot.day).padStart(2, "0")}`
    : null;
  const daysSinceUpdate = latestSnapIso ? daysSince(latestSnapIso) : 0;
  const staleColor = daysSinceUpdate > 35 ? "#dc2626" : daysSinceUpdate > 20 ? "#d97706" : "#9ca3af";

  const [showUsdwForm, setShowUsdwForm] = useState(false);
  const [showUsdwSaleForm, setShowUsdwSaleForm] = useState(false);
  const [showBtcForm, setShowBtcForm] = useState(false);
  const [showSolForm, setShowSolForm] = useState(false);
  const [showBtcSaleForm, setShowBtcSaleForm] = useState(false);
  const [showSolSaleForm, setShowSolSaleForm] = useState(false);
  const [showSnapForm, setShowSnapForm] = useState(false);
  const [cryptoView, setCryptoView] = useState<"cop" | "usd">("cop");
  const [usdwDetailsExpanded, setUsdwDetailsExpanded] = useState(false);
  const [btcDetailsExpanded, setBtcDetailsExpanded] = useState(false);
  const [solDetailsExpanded, setSolDetailsExpanded] = useState(false);

  // Every purchase/sale imported from a Wenia receipt gets "Wenia #<receiptNumber>" in its notes
  // — this set lets the import button warn before saving the same screenshot twice.
  const existingReceiptNumbers = useMemo(() => {
    const all = [...usdwPurchases, ...usdwSales, ...btcPurchases, ...solPurchases, ...btcSales, ...solSales];
    const numbers = new Set<string>();
    for (const row of all) {
      const m = row.notes.match(/Wenia #(\d+)/);
      if (m) numbers.add(m[1]);
    }
    return numbers;
  }, [usdwPurchases, usdwSales, btcPurchases, solPurchases, btcSales, solSales]);

  function handleReceiptSave(parsed: ParsedWeniaReceipt) {
    const notes = `Wenia #${parsed.receiptNumber}`;
    switch (parsed.kind) {
      case "usdw-purchase":
        addUsdwMut.mutate({ date: parsed.date, copAmount: parsed.copAmount, commissionCop: parsed.commissionCop, usdwAmount: parsed.usdwAmount, notes });
        break;
      case "usdw-sale":
        // `estimated` here only ever comes from a resolved "usdw-spend" (a Wenia Card purchase) —
        // a direct USDW-to-COP exchange receipt always has a real copReceived, never estimated.
        addUsdwSaleMut.mutate({ date: parsed.date, usdwAmount: parsed.usdwAmount, commissionCop: parsed.commissionCop, copReceived: parsed.copReceived, isExpense: !!parsed.estimated, notes });
        break;
      case "btc-purchase":
        addBtcMut.mutate({ date: parsed.date, usdwAmount: parsed.usdwAmount, commissionUsdw: parsed.commissionUsdw, btcPriceUsdw: parsed.btcPriceUsdw, btcAmount: parsed.btcAmount, notes });
        break;
      case "btc-sale":
        addBtcSaleMut.mutate({ date: parsed.date, btcAmount: parsed.btcAmount, commissionUsdw: parsed.commissionUsdw, btcPriceUsdw: parsed.btcPriceUsdw, usdwReceived: parsed.usdwReceived, notes });
        break;
      case "sol-purchase":
        addSolMut.mutate({ date: parsed.date, usdwAmount: parsed.usdwAmount, commissionUsdw: parsed.commissionUsdw, solPriceUsdw: parsed.solPriceUsdw, solAmount: parsed.solAmount, notes });
        break;
      case "sol-sale":
        addSolSaleMut.mutate({ date: parsed.date, solAmount: parsed.solAmount, commissionUsdw: parsed.commissionUsdw, solPriceUsdw: parsed.solPriceUsdw, usdwReceived: parsed.usdwReceived, notes });
        break;
    }
  }

  function handleReceiptUpdate(parsed: ParsedWeniaReceipt, matchId: string) {
    const notes = `Wenia #${parsed.receiptNumber}`;
    switch (parsed.kind) {
      case "usdw-purchase":
        updateUsdwMut.mutate({ id: matchId, date: parsed.date, copAmount: parsed.copAmount, commissionCop: parsed.commissionCop, usdwAmount: parsed.usdwAmount, notes });
        break;
      case "usdw-sale":
        updateUsdwSaleMut.mutate({ id: matchId, date: parsed.date, usdwAmount: parsed.usdwAmount, commissionCop: parsed.commissionCop, copReceived: parsed.copReceived, isExpense: !!parsed.estimated, notes });
        break;
      case "btc-purchase":
        updateBtcMut.mutate({ id: matchId, date: parsed.date, usdwAmount: parsed.usdwAmount, commissionUsdw: parsed.commissionUsdw, btcPriceUsdw: parsed.btcPriceUsdw, btcAmount: parsed.btcAmount, notes });
        break;
      case "btc-sale":
        updateBtcSaleMut.mutate({ id: matchId, date: parsed.date, btcAmount: parsed.btcAmount, commissionUsdw: parsed.commissionUsdw, btcPriceUsdw: parsed.btcPriceUsdw, usdwReceived: parsed.usdwReceived, notes });
        break;
      case "sol-purchase":
        updateSolMut.mutate({ id: matchId, date: parsed.date, usdwAmount: parsed.usdwAmount, commissionUsdw: parsed.commissionUsdw, solPriceUsdw: parsed.solPriceUsdw, solAmount: parsed.solAmount, notes });
        break;
      case "sol-sale":
        updateSolSaleMut.mutate({ id: matchId, date: parsed.date, solAmount: parsed.solAmount, commissionUsdw: parsed.commissionUsdw, solPriceUsdw: parsed.solPriceUsdw, usdwReceived: parsed.usdwReceived, notes });
        break;
    }
  }

  // Detects a probable pre-existing manual entry for the same transaction a receipt is about
  // to import, so the user can update it in place instead of creating a duplicate row.
  function findManualMatch(parsed: ParsedWeniaReceipt): ManualMatch | null {
    switch (parsed.kind) {
      case "usdw-purchase": {
        const m = findMatchingManualEntry(usdwPurchases, parsed.date, parsed.copAmount, r => r.copAmount);
        return m ? { id: m.id, date: m.date, amount: m.copAmount, currency: "COP" } : null;
      }
      case "usdw-sale": {
        const m = findMatchingManualEntry(usdwSales, parsed.date, parsed.copReceived, r => r.copReceived);
        return m ? { id: m.id, date: m.date, amount: m.copReceived, currency: "COP" } : null;
      }
      case "btc-purchase": {
        const m = findMatchingManualEntry(btcPurchases, parsed.date, parsed.usdwAmount, r => r.usdwAmount);
        return m ? { id: m.id, date: m.date, amount: m.usdwAmount, currency: "USDW" } : null;
      }
      case "btc-sale": {
        const m = findMatchingManualEntry(btcSales, parsed.date, parsed.usdwReceived, r => r.usdwReceived);
        return m ? { id: m.id, date: m.date, amount: m.usdwReceived, currency: "USDW" } : null;
      }
      case "sol-purchase": {
        const m = findMatchingManualEntry(solPurchases, parsed.date, parsed.usdwAmount, r => r.usdwAmount);
        return m ? { id: m.id, date: m.date, amount: m.usdwAmount, currency: "USDW" } : null;
      }
      case "sol-sale": {
        const m = findMatchingManualEntry(solSales, parsed.date, parsed.usdwReceived, r => r.usdwReceived);
        return m ? { id: m.id, date: m.date, amount: m.usdwReceived, currency: "USDW" } : null;
      }
      case "usdw-spend":
      case "usdw-buy-nocop":
        return null;
    }
  }

  return (
    <>
      {/* Below ~480px a multi-column table either cuts off values or forces horizontal scroll
       * inside it — ResponsiveTable renders both a table and a card-per-row list, and this rule
       * picks which one is actually visible. */}
      <style>{`
        .crypto-table-cards { display: none; }
        @media (max-width: 480px) {
          .crypto-table-wide { display: none !important; }
          .crypto-table-cards { display: block !important; }
        }
      `}</style>
      <ImportReceiptButton onSave={handleReceiptSave} onUpdateMatch={handleReceiptUpdate} findManualMatch={findManualMatch} existingReceiptNumbers={existingReceiptNumbers} />
      {/* Position summary */}
      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 12 }}>{t("crypto.positionTitle")}</div>
        <StatRow label={t("crypto.invested")} value={<Money amount={totalInvested} />} />
        <StatRow label={t("crypto.currentValue")} value={<Money amount={totalCurrentValue} />} valueColor="#059669" />
        <StatRow label={t("crypto.currentValueUsd")} value={<Money amount={totalCurrentValueUsd} currency="USD" />} valueColor="#059669" />
        <StatRow
          label={t("crypto.gainLoss")}
          value={<>{totalGain >= 0 ? "+" : ""}<Money amount={totalGain} /> ({totalGainPct >= 0 ? "+" : ""}{totalGainPct.toFixed(2)}%)</>}
          valueColor={totalGain >= 0 ? "#059669" : "#dc2626"}
        />
        <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13, alignItems: "center" }}>
          <span style={{ color: "#6b7280" }}>
            {t("crypto.sellCommission")} <span style={{ color: "#9ca3af" }}>{t("crypto.defaultPct", { pct: (commissionRate * 100).toFixed(2) })}</span>
          </span>
          <EditableCell
            value={sellCommission}
            edited={(settings?.sellCommission ?? 0) > 0}
            onChange={v => updateSellCommMut.mutate(v)}
          />
        </div>
        <StatRow
          label={t("crypto.netIfSold")}
          value={<>{netIfSold >= 0 ? "+" : ""}<Money amount={netIfSold} /> ({netIfSoldPct >= 0 ? "+" : ""}{netIfSoldPct.toFixed(2)}%)</>}
          valueColor={netIfSold >= 0 ? "#059669" : "#dc2626"}
        />
        <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13, alignItems: "center" }}>
          <span style={{ color: "#6b7280" }}>{t("crypto.defaultExchangeCommission")}</span>
          <PercentEditableCell value={commissionRate} onChange={v => updateRateMut.mutate(v)} />
        </div>
      </div>

      {/* Summary cards */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 12, color: "#6b7280" }}>{t("crypto.viewToggleLabel")}</span>
        <div style={{ display: "inline-flex", border: "1px solid #d1d5db", borderRadius: 6, overflow: "hidden" }}>
          {(["cop", "usd"] as const).map(v => (
            <button
              key={v}
              onClick={() => setCryptoView(v)}
              style={{
                padding: "4px 12px",
                fontSize: 12,
                fontWeight: 600,
                border: "none",
                cursor: "pointer",
                background: cryptoView === v ? "#7c3aed" : "transparent",
                color: cryptoView === v ? "#fff" : "#6b7280",
              }}
            >
              {v === "cop" ? t("crypto.viewCop") : t("crypto.viewUsd")}
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, marginBottom: 16 }}>
        <div style={card}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 12 }}>
            {t("crypto.usdwTitle")}
            {summary.hasUsdwBalanceOverride && (
              <span style={{ fontSize: 11, fontWeight: 400, color: "#9ca3af", marginLeft: 6 }}>{t("crypto.manualBalanceNote")}</span>
            )}
          </div>
          <StatRow label={t("crypto.held")} value={<Money amount={summary.usdwHeld} currency="USDW" />} />
          {cryptoView === "cop" ? (
            <>
              <StatRow label={t("crypto.invested")} value={<Money amount={summary.usdwCostBasisCop} />} />
              <StatRow label={t("crypto.valueInCop")} value={<Money amount={summary.usdValueCop} />} valueColor="#059669" />
              <StatRow label={t("crypto.avgBuyRatePerUsd")} value={summary.avgHeldRate > 0 ? <Money amount={summary.avgHeldRate} /> : "—"} />
            </>
          ) : (
            <StatRow label={t("crypto.invested")} value={<Money amount={summary.usdwHeldDerived} currency="USDW" />} />
          )}

          <CollapsibleDetails expanded={usdwDetailsExpanded} onToggle={() => setUsdwDetailsExpanded(v => !v)}>
            <SectionLabel>{t("crypto.performance")}</SectionLabel>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13, alignItems: "center" }}>
              <span style={{ color: "#6b7280" }}>{t("crypto.growthSincePurchase")}</span>
              <GrowthWithTarget pct={summary.usdGrowthPct} hasData={summary.avgHeldRate > 0} target={null} />
            </div>
            {cryptoView === "cop" ? (
              <>
                <StatRow
                  label={t("crypto.currencyEffectCop")}
                  value={summary.avgHeldRate > 0
                    ? <>{summary.usdwFxEffectCop >= 0 ? "+" : ""}<Money amount={summary.usdwFxEffectCop} /></>
                    : "—"}
                  valueColor={summary.usdwFxEffectCop >= 0 ? "#059669" : "#dc2626"}
                />
                <StatRow
                  label={t("crypto.gainLossCop")}
                  value={summary.usdwHeldDerived > 0 || summary.hasUsdwBalanceOverride
                    ? <>{summary.usdwGainCop >= 0 ? "+" : ""}<Money amount={summary.usdwGainCop} /></>
                    : "—"}
                  valueColor={summary.usdwGainCop >= 0 ? "#059669" : "#dc2626"}
                />
                <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13, alignItems: "center" }}>
                  <span style={{ color: "#6b7280" }}>
                    {t("crypto.sellCommission")} <span style={{ color: "#9ca3af" }}>{t("crypto.defaultPct", { pct: (commissionRate * 100).toFixed(2) })}</span>
                  </span>
                  <EditableCell
                    value={usdwSellCommission}
                    edited={(settings?.usdwSellCommission ?? 0) > 0}
                    onChange={v => updateUsdwSellCommMut.mutate(v)}
                  />
                </div>
                <StatRow
                  label={t("crypto.netIfSold")}
                  value={summary.usdwHeldDerived > 0 || summary.hasUsdwBalanceOverride
                    ? <>{usdwNetIfSoldCop >= 0 ? "+" : ""}<Money amount={usdwNetIfSoldCop} /> ({usdwNetIfSoldPct >= 0 ? "+" : ""}{usdwNetIfSoldPct.toFixed(2)}%)</>
                    : "—"}
                  valueColor={usdwNetIfSoldCop >= 0 ? "#059669" : "#dc2626"}
                />
              </>
            ) : (
              <>
                <StatRow
                  label={t("crypto.gainLossUsd")}
                  value={summary.usdwHeldDerived > 0 || summary.hasUsdwBalanceOverride
                    ? <>{summary.usdwGainUsd >= 0 ? "+" : ""}<Money amount={summary.usdwGainUsd} currency="USDW" /></>
                    : "—"}
                  valueColor={summary.usdwGainUsd >= 0 ? "#059669" : "#dc2626"}
                />
                <StatRow
                  label={t("crypto.netIfSoldUsd")}
                  value={summary.usdwHeldDerived > 0 || summary.hasUsdwBalanceOverride
                    ? <>{usdwNetIfSoldUsd >= 0 ? "+" : ""}<Money amount={usdwNetIfSoldUsd} currency="USDW" /> ({usdwNetIfSoldUsdPct >= 0 ? "+" : ""}{usdwNetIfSoldUsdPct.toFixed(2)}%)</>
                    : "—"}
                  valueColor={usdwNetIfSoldUsd >= 0 ? "#059669" : "#dc2626"}
                />
                <div style={{ fontSize: 11, color: "#9ca3af", textAlign: "right", marginTop: -4 }}>
                  {t("crypto.sellCommission")}: <Money amount={usdwSellCommissionUsd} currency="USDW" /> ({t("crypto.editInCopView")})
                </div>
              </>
            )}

            {cryptoView === "cop" && (
              <>
                <SectionLabel>{t("crypto.realizedTitle")}</SectionLabel>
                <StatRow
                  label={t("crypto.realizedGainCop")}
                  value={usdwSales.some(s => !s.isExpense)
                    ? <>{summary.usdwRealizedGainCop >= 0 ? "+" : ""}<Money amount={summary.usdwRealizedGainCop} /></>
                    : "—"}
                  valueColor={summary.usdwRealizedGainCop >= 0 ? "#059669" : "#dc2626"}
                />
              </>
            )}
          </CollapsibleDetails>
        </div>
        <div style={card}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 12 }}>
            {t("crypto.btcTitle")}
            {summary.hasBtcBalanceOverride && (
              <span style={{ fontSize: 11, fontWeight: 400, color: "#9ca3af", marginLeft: 6 }}>{t("crypto.manualBalanceNote")}</span>
            )}
          </div>
          <StatRow label={t("crypto.held")} value={<Money amount={summary.btcHeld} currency="BTC" />} />
          {cryptoView === "cop" ? (
            <>
              <StatRow label={t("crypto.investedCop")} value={summary.btcCostUsdw > 0 ? <Money amount={summary.btcCostBasisCop} /> : "—"} />
              <StatRow label={t("crypto.valueInCop")} value={<Money amount={summary.btcValueCop} />} valueColor="#059669" />
            </>
          ) : (
            <>
              <StatRow label={t("crypto.investedUsd")} value={summary.btcCostUsdw > 0 ? <Money amount={summary.btcCostUsdw} currency="USDW" /> : "—"} />
              <StatRow label={t("crypto.avgBuyPricePerBtc")} value={summary.avgBtcBuyPriceUsdw > 0 ? <Money amount={summary.avgBtcBuyPriceUsdw} currency="USDW" /> : "—"} />
              <StatRow label={t("crypto.btcPrice")} value={summary.btcPriceUsdNow > 0 ? <Money amount={summary.btcPriceUsdNow} currency="USD" /> : "—"} />
              <StatRow label={t("crypto.valueInUsd")} value={<Money amount={summary.btcValueUsd} currency="USD" />} valueColor="#059669" />
            </>
          )}

          <CollapsibleDetails expanded={btcDetailsExpanded} onToggle={() => setBtcDetailsExpanded(v => !v)}>
            <SectionLabel>{t("crypto.performance")}</SectionLabel>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13, alignItems: "center" }}>
              <span style={{ color: "#6b7280" }}>{t("crypto.growthSincePurchase")}</span>
              <GrowthWithTarget pct={summary.btcGrowthPct} hasData={summary.btcCostUsdw > 0} target={settings?.btcTargetGrowthPct ?? null} />
            </div>
            {cryptoView === "cop" ? (
              <>
                <StatRow
                  label={t("crypto.gainLossCop")}
                  value={summary.btcCostUsdw > 0 || summary.hasBtcBalanceOverride
                    ? <>{summary.btcGainCop >= 0 ? "+" : ""}<Money amount={summary.btcGainCop} /></>
                    : "—"}
                  valueColor={summary.btcGainCop >= 0 ? "#059669" : "#dc2626"}
                />
                <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13, alignItems: "center" }}>
                  <span style={{ color: "#6b7280" }}>
                    {t("crypto.sellCommission")} <span style={{ color: "#9ca3af" }}>{t("crypto.defaultPct", { pct: (commissionRate * 100).toFixed(2) })}</span>
                  </span>
                  <EditableCell
                    value={btcSellCommission}
                    edited={(settings?.btcSellCommission ?? 0) > 0}
                    onChange={v => updateBtcSellCommMut.mutate(v)}
                  />
                </div>
                <StatRow
                  label={t("crypto.netIfSold")}
                  value={summary.btcCostUsdw > 0 || summary.hasBtcBalanceOverride
                    ? <>{btcNetIfSoldCop >= 0 ? "+" : ""}<Money amount={btcNetIfSoldCop} /> ({btcNetIfSoldPct >= 0 ? "+" : ""}{btcNetIfSoldPct.toFixed(2)}%)</>
                    : "—"}
                  valueColor={btcNetIfSoldCop >= 0 ? "#059669" : "#dc2626"}
                />
              </>
            ) : (
              <>
                <StatRow
                  label={t("crypto.gainLossUsd")}
                  value={summary.btcCostUsdw > 0 || summary.hasBtcBalanceOverride
                    ? <>{summary.btcGainUsd >= 0 ? "+" : ""}<Money amount={summary.btcGainUsd} currency="USD" /></>
                    : "—"}
                  valueColor={summary.btcGainUsd >= 0 ? "#059669" : "#dc2626"}
                />
                <StatRow
                  label={t("crypto.netIfSoldUsd")}
                  value={summary.btcCostUsdw > 0 || summary.hasBtcBalanceOverride
                    ? <>{btcNetIfSoldUsd >= 0 ? "+" : ""}<Money amount={btcNetIfSoldUsd} currency="USD" /> ({btcNetIfSoldUsdPct >= 0 ? "+" : ""}{btcNetIfSoldUsdPct.toFixed(2)}%)</>
                    : "—"}
                  valueColor={btcNetIfSoldUsd >= 0 ? "#059669" : "#dc2626"}
                />
                <div style={{ fontSize: 11, color: "#9ca3af", textAlign: "right", marginTop: -4 }}>
                  {t("crypto.sellCommission")}: <Money amount={btcSellCommissionUsd} currency="USD" /> ({t("crypto.editInCopView")})
                </div>
              </>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13, alignItems: "center" }}>
              <span style={{ color: "#6b7280" }}>{t("crypto.targetGrowthLabel")}</span>
              <TargetPercentEditableCell value={settings?.btcTargetGrowthPct ?? null} onChange={v => updateBtcTargetMut.mutate(v)} />
            </div>

            <SectionLabel>{t("crypto.realizedTitle")}</SectionLabel>
            {cryptoView === "cop" ? (
              <StatRow
                label={t("crypto.realizedGainCop")}
                value={btcSales.length > 0
                  ? <>{summary.btcRealizedGainCop >= 0 ? "+" : ""}<Money amount={summary.btcRealizedGainCop} /></>
                  : "—"}
                valueColor={summary.btcRealizedGainCop >= 0 ? "#059669" : "#dc2626"}
              />
            ) : (
              <StatRow
                label={t("crypto.realizedGainUsd")}
                value={btcSales.length > 0
                  ? <>{summary.btcRealizedGainUsdw >= 0 ? "+" : ""}<Money amount={summary.btcRealizedGainUsdw} currency="USDW" /></>
                  : "—"}
                valueColor={summary.btcRealizedGainUsdw >= 0 ? "#059669" : "#dc2626"}
              />
            )}
          </CollapsibleDetails>
        </div>
        <div style={card}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 12 }}>
            {t("crypto.solTitle")}
            {summary.hasSolBalanceOverride && (
              <span style={{ fontSize: 11, fontWeight: 400, color: "#9ca3af", marginLeft: 6 }}>{t("crypto.manualBalanceNote")}</span>
            )}
          </div>
          <StatRow label={t("crypto.held")} value={<Money amount={summary.solHeld} currency="SOL" />} />
          {summary.hasSolBalanceOverride && (
            <>
              <StatRow
                label={t("crypto.stakingYieldSol")}
                value={<>{summary.solStakingYieldSol >= 0 ? "+" : ""}<Money amount={summary.solStakingYieldSol} currency="SOL" /></>}
                valueColor={summary.solStakingYieldSol >= 0 ? "#059669" : "#dc2626"}
              />
              <StatRow
                label={t("crypto.stakingYieldUsd")}
                value={<>{summary.solStakingYieldUsd >= 0 ? "+" : ""}<Money amount={summary.solStakingYieldUsd} currency="USD" /></>}
                valueColor={summary.solStakingYieldUsd >= 0 ? "#059669" : "#dc2626"}
              />
              <StatRow
                label={t("crypto.stakingYieldCop")}
                value={<>{summary.solStakingYieldCop >= 0 ? "+" : ""}<Money amount={summary.solStakingYieldCop} /></>}
                valueColor={summary.solStakingYieldCop >= 0 ? "#059669" : "#dc2626"}
              />
            </>
          )}
          {cryptoView === "cop" ? (
            <>
              <StatRow label={t("crypto.investedCop")} value={summary.solCostUsdw > 0 ? <Money amount={summary.solCostBasisCop} /> : "—"} />
              <StatRow label={t("crypto.valueInCop")} value={<Money amount={summary.solValueCop} />} valueColor="#059669" />
            </>
          ) : (
            <>
              <StatRow label={t("crypto.investedUsd")} value={summary.solCostUsdw > 0 ? <Money amount={summary.solCostUsdw} currency="USDW" /> : "—"} />
              <StatRow label={t("crypto.avgBuyPricePerSol")} value={summary.avgSolBuyPriceUsdw > 0 ? <Money amount={summary.avgSolBuyPriceUsdw} currency="USDW" /> : "—"} />
              <StatRow label={t("crypto.solPrice")} value={summary.solPriceUsdNow > 0 ? <Money amount={summary.solPriceUsdNow} currency="USD" /> : "—"} />
              <StatRow label={t("crypto.valueInUsd")} value={<Money amount={summary.solValueUsd} currency="USD" />} valueColor="#059669" />
            </>
          )}

          <CollapsibleDetails expanded={solDetailsExpanded} onToggle={() => setSolDetailsExpanded(v => !v)}>
            <SectionLabel>{t("crypto.performance")}</SectionLabel>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13, alignItems: "center" }}>
              <span style={{ color: "#6b7280" }}>{t("crypto.growthSincePurchase")}</span>
              <GrowthWithTarget pct={summary.solGrowthPct} hasData={summary.solCostUsdw > 0} target={settings?.solTargetGrowthPct ?? null} />
            </div>
            {cryptoView === "cop" ? (
              <>
                <StatRow
                  label={t("crypto.gainLossCop")}
                  value={summary.solCostUsdw > 0 || summary.hasSolBalanceOverride
                    ? <>{summary.solGainCop >= 0 ? "+" : ""}<Money amount={summary.solGainCop} /></>
                    : "—"}
                  valueColor={summary.solGainCop >= 0 ? "#059669" : "#dc2626"}
                />
                <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13, alignItems: "center" }}>
                  <span style={{ color: "#6b7280" }}>
                    {t("crypto.sellCommission")} <span style={{ color: "#9ca3af" }}>{t("crypto.defaultPct", { pct: (commissionRate * 100).toFixed(2) })}</span>
                  </span>
                  <EditableCell
                    value={solSellCommission}
                    edited={(settings?.solSellCommission ?? 0) > 0}
                    onChange={v => updateSolSellCommMut.mutate(v)}
                  />
                </div>
                <StatRow
                  label={t("crypto.netIfSold")}
                  value={summary.solCostUsdw > 0 || summary.hasSolBalanceOverride
                    ? <>{solNetIfSoldCop >= 0 ? "+" : ""}<Money amount={solNetIfSoldCop} /> ({solNetIfSoldPct >= 0 ? "+" : ""}{solNetIfSoldPct.toFixed(2)}%)</>
                    : "—"}
                  valueColor={solNetIfSoldCop >= 0 ? "#059669" : "#dc2626"}
                />
              </>
            ) : (
              <>
                <StatRow
                  label={t("crypto.gainLossUsd")}
                  value={summary.solCostUsdw > 0 || summary.hasSolBalanceOverride
                    ? <>{summary.solGainUsd >= 0 ? "+" : ""}<Money amount={summary.solGainUsd} currency="USD" /></>
                    : "—"}
                  valueColor={summary.solGainUsd >= 0 ? "#059669" : "#dc2626"}
                />
                <StatRow
                  label={t("crypto.netIfSoldUsd")}
                  value={summary.solCostUsdw > 0 || summary.hasSolBalanceOverride
                    ? <>{solNetIfSoldUsd >= 0 ? "+" : ""}<Money amount={solNetIfSoldUsd} currency="USD" /> ({solNetIfSoldUsdPct >= 0 ? "+" : ""}{solNetIfSoldUsdPct.toFixed(2)}%)</>
                    : "—"}
                  valueColor={solNetIfSoldUsd >= 0 ? "#059669" : "#dc2626"}
                />
                <div style={{ fontSize: 11, color: "#9ca3af", textAlign: "right", marginTop: -4 }}>
                  {t("crypto.sellCommission")}: <Money amount={solSellCommissionUsd} currency="USD" /> ({t("crypto.editInCopView")})
                </div>
              </>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13, alignItems: "center" }}>
              <span style={{ color: "#6b7280" }}>{t("crypto.targetGrowthLabel")}</span>
              <TargetPercentEditableCell value={settings?.solTargetGrowthPct ?? null} onChange={v => updateSolTargetMut.mutate(v)} />
            </div>

            <SectionLabel>{t("crypto.realizedTitle")}</SectionLabel>
            {cryptoView === "cop" ? (
              <StatRow
                label={t("crypto.realizedGainCop")}
                value={solSales.length > 0
                  ? <>{summary.solRealizedGainCop >= 0 ? "+" : ""}<Money amount={summary.solRealizedGainCop} /></>
                  : "—"}
                valueColor={summary.solRealizedGainCop >= 0 ? "#059669" : "#dc2626"}
              />
            ) : (
              <StatRow
                label={t("crypto.realizedGainUsd")}
                value={solSales.length > 0
                  ? <>{summary.solRealizedGainUsdw >= 0 ? "+" : ""}<Money amount={summary.solRealizedGainUsdw} currency="USDW" /></>
                  : "—"}
                valueColor={summary.solRealizedGainUsdw >= 0 ? "#059669" : "#dc2626"}
              />
            )}
          </CollapsibleDetails>
        </div>
      </div>

      {/* Rates snapshot */}
      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: showSnapForm ? 12 : 0 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#374151" }}>{t("crypto.ratesTitle")}</div>
            {summary.latestSnapshot && latestSnapIso && (
              <div style={{ fontSize: 12, color: "#6b7280", marginTop: 2 }}>
                {t("crypto.lastUpdated")} {fmtDate(latestSnapIso)}
                {" "}<span style={{ color: staleColor, fontWeight: 600 }}>
                  ({daysSinceUpdate === 0 ? t("crypto.daysAgoToday") : daysSinceUpdate === 1 ? t("crypto.daysAgoOne") : t("crypto.daysAgoMany", { days: daysSinceUpdate })})
                </span>
                {" · "}{t("crypto.usdCopRateInline")} <strong>{<Money amount={summary.latestSnapshot.usdCopRate} />}</strong>
                {" · "}{t("crypto.btcInline")} <strong>{<Money amount={summary.latestSnapshot.btcPriceUsd} currency="USD" />}</strong>
                {" · "}{t("crypto.solInline")} <strong>{<Money amount={summary.latestSnapshot.solPriceUsd} currency="USD" />}</strong>
              </div>
            )}
          </div>
          {!showSnapForm && <button onClick={() => setShowSnapForm(true)} style={btn()}>{t("crypto.updateRates")}</button>}
        </div>
        {showSnapForm && (
          <SnapshotForm
            onSave={data => { upsertSnapMut.mutate(data); setShowSnapForm(false); }}
            onCancel={() => setShowSnapForm(false)}
            loading={upsertSnapMut.isPending}
          />
        )}
        {snapshots.length > 0 && (
          <ResponsiveTable
            rows={[...snapshots].sort(compareSnapshots).reverse()}
            onDelete={s => deleteSnapMut.mutate({ day: s.day, month: s.month, year: s.year })}
            columns={[
              { header: t("crypto.colDate"), render: s => fmtDate(`${s.year}-${String(s.month).padStart(2, "0")}-${String(s.day).padStart(2, "0")}`) },
              { header: t("crypto.colUsdCop"), render: s => <Money amount={s.usdCopRate} /> },
              { header: t("crypto.colBtcUsd"), render: s => <Money amount={s.btcPriceUsd} currency="USD" /> },
              { header: t("crypto.colSolUsd"), render: s => <Money amount={s.solPriceUsd} currency="USD" /> },
              { header: t("crypto.colUsdwBalance"), render: s => s.usdwBalance != null ? <Money amount={s.usdwBalance} currency="USDW" /> : "—" },
              { header: t("crypto.colBtcBalance"), render: s => s.btcBalance != null ? <Money amount={s.btcBalance} currency="BTC" /> : "—" },
              { header: t("crypto.colSolBalance"), render: s => s.solBalance != null ? <Money amount={s.solBalance} currency="SOL" /> : "—" },
            ]}
          />
        )}
      </div>

      {/* USDW purchases */}
      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: showUsdwForm ? 12 : 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#374151" }}>{t("crypto.usdwPurchasesTitle")}</div>
          {!showUsdwForm && <button onClick={() => setShowUsdwForm(true)} style={btn()}>{t("crypto.addPurchase")}</button>}
        </div>
        {showUsdwForm && (
          <UsdwPurchaseForm
            onSave={data => { addUsdwMut.mutate(data); setShowUsdwForm(false); }}
            onCancel={() => setShowUsdwForm(false)}
            loading={addUsdwMut.isPending}
            commissionRate={commissionRate}
          />
        )}
        {usdwPurchases.length === 0 ? (
          <div style={{ padding: "12px 0", color: "#9ca3af", fontSize: 12 }}>{t("crypto.noEntries")}</div>
        ) : (
          <ResponsiveTable
            rows={[...usdwPurchases].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())}
            onDelete={p => deleteUsdwMut.mutate(p.id)}
            columns={[
              { header: t("crypto.colDate"), render: p => fmtDate(p.date) },
              { header: t("crypto.colCopPaid"), render: p => <Money amount={p.copAmount} /> },
              { header: t("crypto.colCommission"), render: p => <Money amount={p.commissionCop} /> },
              { header: t("crypto.colUsdwReceived"), render: p => <Money amount={p.usdwAmount} currency="USDW" /> },
              { header: t("crypto.colImpliedRate"), render: p => <Money amount={p.copAmount / p.usdwAmount} /> },
              { header: t("crypto.colNotes"), render: p => p.notes || "—" },
            ]}
          />
        )}
      </div>

      {/* USDW sales */}
      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: showUsdwSaleForm ? 12 : 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#374151" }}>{t("crypto.usdwSalesTitle")}</div>
          {!showUsdwSaleForm && <button onClick={() => setShowUsdwSaleForm(true)} style={btn("#dc2626")}>{t("crypto.addSale")}</button>}
        </div>
        {showUsdwSaleForm && (
          <UsdwSaleForm
            onSave={data => { addUsdwSaleMut.mutate(data); setShowUsdwSaleForm(false); }}
            onCancel={() => setShowUsdwSaleForm(false)}
            loading={addUsdwSaleMut.isPending}
            availableUsdw={summary.usdwHeld}
            suggestedRate={summary.usdCopRateNow}
            commissionRate={commissionRate}
          />
        )}
        {usdwSales.length === 0 ? (
          <div style={{ padding: "12px 0", color: "#9ca3af", fontSize: 12 }}>{t("crypto.noEntries")}</div>
        ) : (
          <ResponsiveTable
            rows={[...usdwSales].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())}
            onDelete={s => deleteUsdwSaleMut.mutate(s.id)}
            columns={[
              { header: t("crypto.colDate"), render: s => fmtDate(s.date) },
              { header: t("crypto.colUsdwSold"), render: s => <Money amount={s.usdwAmount} currency="USDW" /> },
              { header: t("crypto.colCommission"), render: s => <Money amount={s.commissionCop} /> },
              { header: t("crypto.colCopReceived"), render: s => <Money amount={s.copReceived} /> },
              {
                header: t("crypto.colIsExpense"), render: s => (
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer", color: s.isExpense ? "#d97706" : "#9ca3af", fontSize: 11 }}>
                    <input
                      type="checkbox"
                      checked={s.isExpense}
                      onChange={e => updateUsdwSaleIsExpenseMut.mutate({ id: s.id, isExpense: e.target.checked })}
                    />
                    {t("crypto.isExpenseLabel")}
                  </label>
                ),
              },
              { header: t("crypto.colNotes"), render: s => s.notes || "—" },
            ]}
          />
        )}
      </div>

      {/* BTC purchases */}
      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: showBtcForm ? 12 : 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#374151" }}>{t("crypto.btcExchangesTitle")}</div>
          {!showBtcForm && <button onClick={() => setShowBtcForm(true)} style={btn()}>{t("crypto.addExchange")}</button>}
        </div>
        {showBtcForm && (
          <BtcPurchaseForm
            onSave={data => { addBtcMut.mutate(data); setShowBtcForm(false); }}
            onCancel={() => setShowBtcForm(false)}
            loading={addBtcMut.isPending}
            commissionRate={commissionRate}
            availableUsdw={summary.usdwHeld}
          />
        )}
        {btcPurchases.length === 0 ? (
          <div style={{ padding: "12px 0", color: "#9ca3af", fontSize: 12 }}>{t("crypto.noEntries")}</div>
        ) : (
          <ResponsiveTable
            rows={[...btcPurchases].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())}
            onDelete={p => deleteBtcMut.mutate(p.id)}
            columns={[
              { header: t("crypto.colDate"), render: p => fmtDate(p.date) },
              { header: t("crypto.colUsdwIn"), render: p => <Money amount={p.usdwAmount} currency="USDW" /> },
              { header: t("crypto.colCommission"), render: p => <Money amount={p.commissionUsdw} currency="USDW" /> },
              { header: t("crypto.btcPrice"), render: p => <Money amount={p.btcPriceUsdw} currency="USDW" /> },
              { header: t("crypto.colBtcReceived"), render: p => <Money amount={p.btcAmount} currency="BTC" /> },
              { header: t("crypto.colNotes"), render: p => p.notes || "—" },
            ]}
          />
        )}
      </div>

      {/* BTC sales */}
      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: showBtcSaleForm ? 12 : 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#374151" }}>{t("crypto.btcSalesTitle")}</div>
          {!showBtcSaleForm && <button onClick={() => setShowBtcSaleForm(true)} style={btn("#dc2626")}>{t("crypto.addSale")}</button>}
        </div>
        {showBtcSaleForm && (
          <BtcSaleForm
            onSave={data => { addBtcSaleMut.mutate(data); setShowBtcSaleForm(false); }}
            onCancel={() => setShowBtcSaleForm(false)}
            loading={addBtcSaleMut.isPending}
            availableBtc={summary.btcHeld}
            commissionRate={commissionRate}
          />
        )}
        {btcSales.length === 0 ? (
          <div style={{ padding: "12px 0", color: "#9ca3af", fontSize: 12 }}>{t("crypto.noEntries")}</div>
        ) : (
          <ResponsiveTable
            rows={[...btcSales].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())}
            onDelete={s => deleteBtcSaleMut.mutate(s.id)}
            columns={[
              { header: t("crypto.colDate"), render: s => fmtDate(s.date) },
              { header: t("crypto.colBtcSold"), render: s => <Money amount={s.btcAmount} currency="BTC" /> },
              { header: t("crypto.colCommission"), render: s => <Money amount={s.commissionUsdw} currency="USDW" /> },
              { header: t("crypto.btcPrice"), render: s => <Money amount={s.btcPriceUsdw} currency="USDW" /> },
              { header: t("crypto.colUsdwReceivedShort"), render: s => <Money amount={s.usdwReceived} currency="USDW" /> },
              { header: t("crypto.colNotes"), render: s => s.notes || "—" },
            ]}
          />
        )}
      </div>

      {/* SOL purchases */}
      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: showSolForm ? 12 : 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#374151" }}>{t("crypto.solExchangesTitle")}</div>
          {!showSolForm && <button onClick={() => setShowSolForm(true)} style={btn()}>{t("crypto.addExchange")}</button>}
        </div>
        {showSolForm && (
          <SolPurchaseForm
            onSave={data => { addSolMut.mutate(data); setShowSolForm(false); }}
            onCancel={() => setShowSolForm(false)}
            loading={addSolMut.isPending}
            commissionRate={commissionRate}
            availableUsdw={summary.usdwHeld}
          />
        )}
        {solPurchases.length === 0 ? (
          <div style={{ padding: "12px 0", color: "#9ca3af", fontSize: 12 }}>{t("crypto.noEntries")}</div>
        ) : (
          <ResponsiveTable
            rows={[...solPurchases].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())}
            onDelete={p => deleteSolMut.mutate(p.id)}
            columns={[
              { header: t("crypto.colDate"), render: p => fmtDate(p.date) },
              { header: t("crypto.colUsdwIn"), render: p => <Money amount={p.usdwAmount} currency="USDW" /> },
              { header: t("crypto.colCommission"), render: p => <Money amount={p.commissionUsdw} currency="USDW" /> },
              { header: t("crypto.solPrice"), render: p => <Money amount={p.solPriceUsdw} currency="USDW" /> },
              { header: t("crypto.colSolReceived"), render: p => <Money amount={p.solAmount} currency="SOL" /> },
              { header: t("crypto.colNotes"), render: p => p.notes || "—" },
            ]}
          />
        )}
      </div>

      {/* SOL sales */}
      <div style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: showSolSaleForm ? 12 : 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#374151" }}>{t("crypto.solSalesTitle")}</div>
          {!showSolSaleForm && <button onClick={() => setShowSolSaleForm(true)} style={btn("#dc2626")}>{t("crypto.addSale")}</button>}
        </div>
        {showSolSaleForm && (
          <SolSaleForm
            onSave={data => { addSolSaleMut.mutate(data); setShowSolSaleForm(false); }}
            onCancel={() => setShowSolSaleForm(false)}
            loading={addSolSaleMut.isPending}
            availableSol={summary.solHeld}
            commissionRate={commissionRate}
          />
        )}
        {solSales.length === 0 ? (
          <div style={{ padding: "12px 0", color: "#9ca3af", fontSize: 12 }}>{t("crypto.noEntries")}</div>
        ) : (
          <ResponsiveTable
            rows={[...solSales].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())}
            onDelete={s => deleteSolSaleMut.mutate(s.id)}
            columns={[
              { header: t("crypto.colDate"), render: s => fmtDate(s.date) },
              { header: t("crypto.colSolSold"), render: s => <Money amount={s.solAmount} currency="SOL" /> },
              { header: t("crypto.colCommission"), render: s => <Money amount={s.commissionUsdw} currency="USDW" /> },
              { header: t("crypto.solPrice"), render: s => <Money amount={s.solPriceUsdw} currency="USDW" /> },
              { header: t("crypto.colUsdwReceivedShort"), render: s => <Money amount={s.usdwReceived} currency="USDW" /> },
              { header: t("crypto.colNotes"), render: s => s.notes || "—" },
            ]}
          />
        )}
      </div>
    </>
  );
}

interface TableColumn<T> {
  header: string;
  render: (row: T) => React.ReactNode;
}

/** Renders a dated, deletable list two ways at once: a normal table for wide screens, and a
 * stacked card-per-row list for narrow ones (CSS media query toggles which is visible — see the
 * ".crypto-table-wide"/".crypto-table-cards" rule declared once near the top of CryptoTab). A
 * multi-column table just doesn't fit a phone width without either cutting off values or forcing
 * horizontal scroll inside it; the first column becomes each card's title, the rest become
 * label/value lines. */
function ResponsiveTable<T extends { id: string }>({ columns, rows, onDelete }: {
  columns: TableColumn<T>[];
  rows: T[];
  onDelete: (row: T) => void;
}) {
  const [titleCol, ...restCols] = columns;
  return (
    <>
      <div className="crypto-table-wide" style={{ marginTop: 12, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr>
              {columns.map(c => (
                <th key={c.header} style={{ padding: "6px 10px", textAlign: "left", fontSize: 11, color: "#9ca3af", fontWeight: 600 }}>{c.header}</th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.id} style={{ borderTop: "1px solid #e5e7eb" }}>
                {columns.map(c => <td key={c.header} style={{ padding: "7px 10px" }}>{c.render(row)}</td>)}
                <td style={{ padding: "7px 10px", textAlign: "right" }}>
                  <button onClick={() => onDelete(row)} style={{ background: "none", border: "none", cursor: "pointer", color: "#d1d5db", fontSize: 11 }}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="crypto-table-cards" style={{ marginTop: 12 }}>
        {rows.map(row => (
          <div key={row.id} style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: 10, marginBottom: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontWeight: 700, fontSize: 13, color: "#374151" }}>{titleCol.render(row)}</span>
              <button onClick={() => onDelete(row)} style={{ background: "none", border: "none", cursor: "pointer", color: "#d1d5db", fontSize: 11 }}>✕</button>
            </div>
            {restCols.map(c => (
              <div key={c.header} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0", fontSize: 12 }}>
                <span style={{ color: "#9ca3af" }}>{c.header}</span>
                <span style={{ fontWeight: 600, color: "#1f2937" }}>{c.render(row)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

function StatRow({ label: l, value, valueColor }: { label: string; value: React.ReactNode; valueColor?: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "2px 12px", padding: "4px 0", fontSize: 13 }}>
      <span style={{ color: "#6b7280" }}>{l}</span>
      <span style={{ fontWeight: 600, color: valueColor ?? "#1f2937", textAlign: "right" }}>{value}</span>
    </div>
  );
}

/** Small uppercase divider used to group related StatRows within a card. */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: 10, fontWeight: 700, color: "#9ca3af", letterSpacing: "0.04em", textTransform: "uppercase",
      marginTop: 10, marginBottom: 4, paddingTop: 8, borderTop: "1px solid #f3f4f6",
    }}>
      {children}
    </div>
  );
}

/** Collapses a card's secondary sections (performance/realized detail) behind a toggle so the
 * card reads as just the essentials (held, value, %) until you ask for more — mainly to cut down
 * on scroll depth on narrow screens, where three stacked cards each showing every row felt dense. */
function CollapsibleDetails({ expanded, onToggle, children }: { expanded: boolean; onToggle: () => void; children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <>
      {expanded && children}
      <button
        onClick={onToggle}
        style={{
          marginTop: 8, padding: "4px 0", background: "none", border: "none", cursor: "pointer",
          color: "#7c3aed", fontSize: 12, fontWeight: 600, width: "100%", textAlign: "center",
        }}
      >
        {expanded ? t("crypto.hideDetails") : t("crypto.showDetails")}
      </button>
    </>
  );
}

/** Click-to-edit percentage (stored internally as a decimal rate, e.g. 0.001 = 0.10%). */
function PercentEditableCell({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");

  function start() {
    setText(String(value * 100));
    setEditing(true);
  }

  function done() {
    const pct = Number(text.replace(",", "."));
    if (!isNaN(pct) && pct >= 0) onChange(pct / 100);
    setEditing(false);
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={text}
        onChange={e => setText(e.target.value)}
        onBlur={done}
        onKeyDown={e => { if (e.key === "Enter") done(); if (e.key === "Escape") setEditing(false); }}
        style={{ width: 70, padding: "3px 6px", borderRadius: 6, border: "2px solid #6366f1", fontSize: 12, textAlign: "right", outline: "none" }}
      />
    );
  }

  return (
    <span
      onClick={start}
      title={t("crypto.clickToEdit")}
      style={{
        cursor: "text", padding: "3px 8px", borderRadius: 6,
        background: value > 0 ? "#ede9fe" : "#f9fafb",
        color: value > 0 ? "#4f46e5" : "#9ca3af",
        fontWeight: value > 0 ? 700 : 400, fontSize: 12,
        display: "inline-block", minWidth: 50, textAlign: "right",
        border: "1px dashed", borderColor: value > 0 ? "#a5b4fc" : "#e5e7eb",
      }}
    >
      {(value * 100).toFixed(2)}%
    </span>
  );
}

/** Growth-since-purchase display that highlights (green badge) once it reaches a user-set
 * target % — the "sell when I'm up 10%" signal, surfaced right where you'd check your position
 * instead of needing a push notification. */
function GrowthWithTarget({ pct, hasData, target }: { pct: number; hasData: boolean; target: number | null }) {
  const { t } = useTranslation();
  if (!hasData) return <span style={{ fontWeight: 600, color: "#1f2937" }}>—</span>;
  const metTarget = target != null && target > 0 && pct >= target;
  if (metTarget) {
    return (
      <span
        title={t("crypto.targetReachedTooltip", { pct: target.toFixed(2) })}
        style={{
          fontWeight: 700, fontSize: 13, padding: "2px 10px", borderRadius: 99,
          background: "#dcfce7", color: "#15803d", border: "1px solid #86efac",
        }}
      >
        🎯 +{pct.toFixed(2)}%
      </span>
    );
  }
  return (
    <span style={{ fontWeight: 600, color: pct >= 0 ? "#059669" : "#dc2626" }}>
      {pct >= 0 ? "+" : ""}{pct.toFixed(2)}%
    </span>
  );
}

/** Click-to-edit target growth % (plain percent, e.g. 10 = 10%). Empty/zero clears the target. */
function TargetPercentEditableCell({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");

  function start() {
    setText(value != null ? String(value) : "");
    setEditing(true);
  }

  function done() {
    const trimmed = text.trim();
    if (trimmed === "") {
      onChange(null);
    } else {
      const pct = Number(trimmed.replace(",", "."));
      onChange(!isNaN(pct) && pct > 0 ? pct : null);
    }
    setEditing(false);
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={text}
        placeholder={t("crypto.placeholderTargetPct")}
        onChange={e => setText(e.target.value)}
        onBlur={done}
        onKeyDown={e => { if (e.key === "Enter") done(); if (e.key === "Escape") setEditing(false); }}
        style={{ width: 70, padding: "3px 6px", borderRadius: 6, border: "2px solid #6366f1", fontSize: 12, textAlign: "right", outline: "none" }}
      />
    );
  }

  return (
    <span
      onClick={start}
      title={t("crypto.clickToEdit")}
      style={{
        cursor: "text", padding: "3px 8px", borderRadius: 6,
        background: value != null ? "#ede9fe" : "#f9fafb",
        color: value != null ? "#4f46e5" : "#9ca3af",
        fontWeight: value != null ? 700 : 400, fontSize: 12,
        display: "inline-block", minWidth: 50, textAlign: "right",
        border: "1px dashed", borderColor: value != null ? "#a5b4fc" : "#e5e7eb",
      }}
    >
      {value != null ? `+${value.toFixed(2)}%` : "—"}
    </span>
  );
}

// ── Forms ─────────────────────────────────────────────────────────────

type ReceiptRowStatus = "parsing" | "ready" | "saved" | "error";
interface ReceiptRow {
  id: string;
  fileName: string;
  status: ReceiptRowStatus;
  parsed?: ParsedWeniaReceipt;
  error?: string;
  // Lets you correct a `copReceived` valued at today's live rate (see "estimated" on
  // ParsedWeniaReceipt) before saving, e.g. when importing a receipt well after the fact.
  copOverride?: string;
  // A probable pre-existing manual entry for the same transaction (see findMatchingManualEntry).
  // null once the user has chosen to save as a new entry instead of updating the match.
  manualMatch?: ManualMatch | null;
}

/** Finds a manually-entered purchase/sale that's probably the same transaction a receipt is
 * about to import — same calendar day, and its own key amount within ~2% (manual entries get
 * rounded differently than what OCR reads off the receipt). Rows already tagged with a Wenia
 * receipt number are skipped — that case is handled separately, by exact receipt-number match. */
export function findMatchingManualEntry<T extends { id: string; date: string; notes: string }>(
  rows: T[],
  targetDate: string,
  targetAmount: number,
  amountOf: (row: T) => number
): T | null {
  const targetDay = new Date(targetDate).toISOString().slice(0, 10);
  const candidates = rows.filter(r => {
    if (/Wenia #\d+/.test(r.notes)) return false;
    if (new Date(r.date).toISOString().slice(0, 10) !== targetDay) return false;
    const tolerance = Math.max(0.0001, 0.02 * Math.abs(targetAmount));
    return Math.abs(amountOf(r) - targetAmount) <= tolerance;
  });
  if (candidates.length === 0) return null;
  return candidates.sort((a, b) => Math.abs(amountOf(a) - targetAmount) - Math.abs(amountOf(b) - targetAmount))[0];
}

interface ManualMatch { id: string; date: string; amount: number; currency: string }

/** A direct camera photo (as opposed to a screenshot) can be several MB — on a slow mobile
 * connection, uploading it can take long enough that Vercel's edge gives up on the request
 * before our function ever starts (a 504 with no server-side trace at all, since the request
 * body never finished arriving). OCR only needs the text to be legible, not full camera
 * resolution, so downscale client-side before upload — best-effort: any decode failure (e.g. an
 * exotic format a browser can't draw to canvas) just falls back to uploading the original file. */
async function resizeImageForUpload(file: File, maxDimension = 1600, quality = 0.85): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    if (scale >= 1) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob: Blob | null = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) return file;
    return new File([blob], file.name, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** Lets you photograph a Wenia "Transacción exitosa" receipt instead of typing the purchase/sale
 * in by hand — OCR (free, local, via tesseract.js) reads the amounts, then you just confirm
 * before it's saved. Accepts several images at once since receipts come one-per-transaction. */
function ImportReceiptButton({ onSave, onUpdateMatch, findManualMatch, existingReceiptNumbers }: {
  onSave: (parsed: ParsedWeniaReceipt) => void;
  onUpdateMatch: (parsed: ParsedWeniaReceipt, matchId: string) => void;
  findManualMatch: (parsed: ParsedWeniaReceipt) => ManualMatch | null;
  existingReceiptNumbers: Set<string>;
}) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ReceiptRow[]>([]);

  async function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    const newRows: ReceiptRow[] = files.map((f, i) => ({ id: `${Date.now()}-${i}-${f.name}`, fileName: f.name, status: "parsing" }));
    setRows(prev => [...prev, ...newRows]);
    files.forEach((file, i) => {
      const rowId = newRows[i].id;
      (async () => {
        try {
          const upload = await resizeImageForUpload(file);
          const formData = new FormData();
          formData.append("file", upload);
          const res = await fetch("/api/crypto/parse-receipt", { method: "POST", body: formData });
          const data = await res.json();
          if (!res.ok) {
            setRows(prev => prev.map(r => r.id === rowId ? { ...r, status: "error", error: data.error ?? t("crypto.importReceiptFailed") } : r));
            return;
          }
          const parsed = data as ParsedWeniaReceipt;
          const manualMatch = findManualMatch(parsed);
          setRows(prev => prev.map(r => r.id === rowId ? { ...r, status: "ready", parsed, manualMatch } : r));
        } catch {
          setRows(prev => prev.map(r => r.id === rowId ? { ...r, status: "error", error: t("crypto.importReceiptFailed") } : r));
        }
      })();
    });
  }

  function kindLabel(kind: ParsedWeniaReceipt["kind"]): string {
    switch (kind) {
      case "usdw-purchase": return t("crypto.usdwPurchasesTitle");
      case "usdw-sale": return t("crypto.usdwSalesTitle");
      case "btc-purchase": return t("crypto.btcExchangesTitle");
      case "btc-sale": return t("crypto.btcSalesTitle");
      case "sol-purchase": return t("crypto.solExchangesTitle");
      case "sol-sale": return t("crypto.solSalesTitle");
      // The API always resolves "usdw-spend"/"usdw-buy-nocop" into a "usdw-sale"/"usdw-purchase"
      // before responding — these cases only exist to satisfy the shared type, never actually render.
      case "usdw-spend": return t("crypto.usdwSalesTitle");
      case "usdw-buy-nocop": return t("crypto.usdwPurchasesTitle");
    }
  }

  function summaryLine(p: ParsedWeniaReceipt): string {
    switch (p.kind) {
      case "usdw-purchase": return `${fmtDate(p.date)} · ${p.copAmount.toLocaleString("es-CO")} COP → ${p.usdwAmount} USDW`;
      case "usdw-sale": return `${fmtDate(p.date)} · ${p.usdwAmount} USDW → ${p.copReceived.toLocaleString("es-CO")} COP`;
      case "btc-purchase": return `${fmtDate(p.date)} · ${p.usdwAmount} USDW → ${p.btcAmount} BTC @ ${p.btcPriceUsdw}`;
      case "btc-sale": return `${fmtDate(p.date)} · ${p.btcAmount} BTC → ${p.usdwReceived} USDW @ ${p.btcPriceUsdw}`;
      case "sol-purchase": return `${fmtDate(p.date)} · ${p.usdwAmount} USDW → ${p.solAmount} SOL @ ${p.solPriceUsdw}`;
      case "sol-sale": return `${fmtDate(p.date)} · ${p.solAmount} SOL → ${p.usdwReceived} USDW @ ${p.solPriceUsdw}`;
      case "usdw-spend": return `${fmtDate(p.date)} · ${p.usdwAmount} USDW`;
      case "usdw-buy-nocop": return `${fmtDate(p.date)} · ${p.usdwAmount} USDW`;
    }
  }

  return (
    <div>
      <label style={{
        display: "inline-flex", alignItems: "center", padding: "6px 14px", borderRadius: 6,
        border: "1px solid #c7d2fe", background: "#eef2ff", color: "#4338ca", fontWeight: 600,
        fontSize: 13, cursor: "pointer",
      }}>
        {t("crypto.importReceipt")}
        <input type="file" accept="image/*" multiple onChange={handleFiles} style={{ display: "none" }} />
      </label>
      {rows.length > 0 && (
        <div style={{ ...card, marginTop: 12, marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 8 }}>{t("crypto.importReceipt")}</div>
          {rows.map(row => {
            const duplicate = row.parsed ? existingReceiptNumbers.has(row.parsed.receiptNumber) : false;
            return (
              <div key={row.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderTop: "1px solid #f3f4f6", fontSize: 12, gap: 8 }}>
                <div style={{ flex: 1 }}>
                  {row.status === "parsing" && <span style={{ color: "#9ca3af" }}>{row.fileName} · {t("crypto.importReceiptParsing")}</span>}
                  {row.status === "error" && <span style={{ color: "#dc2626" }}>{row.fileName}: {row.error}</span>}
                  {row.parsed && (
                    <>
                      <span style={{ fontWeight: 600, color: "#374151" }}>{kindLabel(row.parsed.kind)}</span>
                      <span style={{ color: "#6b7280" }}> · {summaryLine(row.parsed)}</span>
                      {(row.parsed.kind === "usdw-sale" || row.parsed.kind === "usdw-purchase") && row.parsed.estimated && row.status === "ready" && (
                        <div style={{ marginTop: 4, display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ color: "#d97706", fontSize: 11 }}>{t("crypto.importReceiptEstimatedRate")}</span>
                          <input
                            style={{ ...input, width: 120, padding: "3px 6px" }}
                            type="number" step="any"
                            value={row.copOverride ?? String(row.parsed.kind === "usdw-sale" ? row.parsed.copReceived : row.parsed.copAmount)}
                            onChange={e => setRows(prev => prev.map(r => r.id === row.id ? { ...r, copOverride: e.target.value } : r))}
                          />
                        </div>
                      )}
                      {duplicate && row.status === "ready" && (
                        <div style={{ color: "#d97706", fontSize: 11 }}>{t("crypto.importReceiptDuplicate")}</div>
                      )}
                      {!duplicate && row.manualMatch && row.status === "ready" && (
                        <div style={{ marginTop: 4, color: "#d97706", fontSize: 11 }}>
                          {t("crypto.manualMatchFound", { date: fmtDate(row.manualMatch.date), amount: row.manualMatch.amount.toLocaleString("es-CO"), currency: row.manualMatch.currency })}
                        </div>
                      )}
                      {row.status === "saved" && <div style={{ color: "#059669", fontSize: 11 }}>{t("crypto.importReceiptSaved")}</div>}
                    </>
                  )}
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  {row.status === "ready" && (() => {
                    const parsed = row.parsed!;
                    function withOverride(): ParsedWeniaReceipt {
                      let toSave = parsed;
                      if (row.copOverride) {
                        if (parsed.kind === "usdw-sale") toSave = { ...parsed, copReceived: Number(row.copOverride) || parsed.copReceived };
                        else if (parsed.kind === "usdw-purchase") toSave = { ...parsed, copAmount: Number(row.copOverride) || parsed.copAmount };
                      }
                      return toSave;
                    }
                    if (!duplicate && row.manualMatch) {
                      return (
                        <>
                          <button
                            onClick={() => {
                              onUpdateMatch(withOverride(), row.manualMatch!.id);
                              setRows(prev => prev.map(r => r.id === row.id ? { ...r, status: "saved" } : r));
                            }}
                            style={btn()}
                          >{t("crypto.replaceExisting")}</button>
                          <button
                            onClick={() => setRows(prev => prev.map(r => r.id === row.id ? { ...r, manualMatch: null } : r))}
                            style={{ ...btn(), background: "#fff", color: "#4338ca" }}
                          >{t("crypto.createNewInstead")}</button>
                        </>
                      );
                    }
                    return (
                      <button
                        onClick={() => {
                          onSave(withOverride());
                          setRows(prev => prev.map(r => r.id === row.id ? { ...r, status: "saved" } : r));
                        }}
                        style={{ ...btn(), opacity: duplicate ? 0.5 : 1 }}
                        disabled={duplicate}
                      >{t("crypto.save")}</button>
                    );
                  })()}
                  <button
                    onClick={() => setRows(prev => prev.filter(r => r.id !== row.id))}
                    style={{ background: "none", border: "none", cursor: "pointer", color: "#d1d5db", fontSize: 11 }}
                  >✕</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function UsdwPurchaseForm({ onSave, onCancel, loading, commissionRate }: {
  onSave: (data: { date: string; copAmount: number; commissionCop: number; usdwAmount: number; notes?: string }) => void;
  onCancel: () => void;
  loading: boolean;
  commissionRate: number;
}) {
  const { t } = useTranslation();
  const [date, setDate] = useState(todayInput());
  const [copAmount, setCopAmount] = useState("");
  const [commissionCop, setCommissionCop] = useState("0");
  const [commissionTouched, setCommissionTouched] = useState(false);
  const [usdwAmount, setUsdwAmount] = useState("");
  const [notes, setNotes] = useState("");

  function handleCopAmountChange(raw: string) {
    const formatted = formatCopInput(raw);
    setCopAmount(formatted);
    if (!commissionTouched) {
      const cop = parse(formatted);
      const defaultComm = Math.round(cop * commissionRate * 100) / 100;
      setCommissionCop(defaultComm > 0 ? formatCopInput(String(defaultComm).replace(".", ",")) : "0");
    }
  }

  function handleSubmit() {
    const cop = parse(copAmount);
    const comm = parse(commissionCop);
    const usdw = Number(usdwAmount);
    if (!date || !cop || !usdw) return;
    onSave({ date, copAmount: cop, commissionCop: comm, usdwAmount: usdw, notes });
  }

  return (
    <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
        <div>
          <span style={label}>{t("crypto.colDate")}</span>
          <input style={input} type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.copPaidTotal")}</span>
          <input style={input} placeholder={t("crypto.placeholderCopAmount")} value={copAmount}
            onChange={e => handleCopAmountChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.commissionCopLabel")} <span style={{ color: "#9ca3af" }}>{t("crypto.defaultPct", { pct: (commissionRate * 100).toFixed(2) })}</span></span>
          <input style={input} placeholder={t("crypto.placeholderZero")} value={commissionCop}
            onChange={e => {
              setCommissionTouched(true);
              setCommissionCop(formatCopInput(e.target.value));
            }} />
        </div>
        <div>
          <span style={label}>{t("crypto.colUsdwReceived")}</span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderUsdwAmount")} value={usdwAmount} onChange={e => setUsdwAmount(e.target.value)} />
        </div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <span style={label}>{t("crypto.colNotes")}</span>
        <input style={input} placeholder={t("crypto.optional")} value={notes} onChange={e => setNotes(e.target.value)} />
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={handleSubmit} style={btn()} disabled={loading}>{loading ? t("crypto.saving") : t("crypto.save")}</button>
        <button onClick={onCancel} style={ghost}>{t("crypto.cancel")}</button>
      </div>
    </div>
  );
}

function UsdwSaleForm({ onSave, onCancel, loading, availableUsdw, suggestedRate, commissionRate }: {
  onSave: (data: { date: string; usdwAmount: number; commissionCop: number; copReceived: number; isExpense?: boolean; notes?: string }) => void;
  onCancel: () => void;
  loading: boolean;
  availableUsdw: number;
  suggestedRate: number;
  commissionRate: number;
}) {
  const { t } = useTranslation();
  const [date, setDate] = useState(todayInput());
  const [usdwAmount, setUsdwAmount] = useState("");
  const [commissionCop, setCommissionCop] = useState("0");
  const [commissionTouched, setCommissionTouched] = useState(false);
  const [copReceived, setCopReceived] = useState("");
  const [copReceivedTouched, setCopReceivedTouched] = useState(false);
  const [isExpense, setIsExpense] = useState(false);
  const [notes, setNotes] = useState("");

  function handleUsdwAmountChange(raw: string) {
    setUsdwAmount(raw);
    const usdw = Number(raw) || 0;
    let nextCommission = commissionCop;
    if (!commissionTouched) {
      const grossCop = usdw * suggestedRate;
      const defaultComm = Math.round(grossCop * commissionRate * 100) / 100;
      nextCommission = defaultComm > 0 ? formatCopInput(String(defaultComm).replace(".", ",")) : "0";
      setCommissionCop(nextCommission);
    }
    if (!copReceivedTouched) {
      const comm = parse(nextCommission);
      const suggested = Math.max(usdw * suggestedRate - comm, 0);
      setCopReceived(suggested > 0 ? formatCopInput(String(Math.round(suggested)).replace(".", ",")) : "");
    }
  }

  const usdwExceedsAvailable = Number(usdwAmount) > availableUsdw;

  function handleSubmit() {
    const usdw = Number(usdwAmount);
    const comm = parse(commissionCop);
    const received = parse(copReceived);
    if (!date || !usdw || !received || usdwExceedsAvailable) return;
    onSave({ date, usdwAmount: usdw, commissionCop: comm, copReceived: received, isExpense, notes });
  }

  return (
    <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
        <div>
          <span style={label}>{t("crypto.colDate")}</span>
          <input style={input} type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.usdwAmountToSellLabel")} <span style={{ color: "#9ca3af" }}>{t("crypto.availableLabel")} {<Money amount={availableUsdw} currency="USDW" />}</span></span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderUsdwAmount")} value={usdwAmount} onChange={e => handleUsdwAmountChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.commissionCopLabel")} <span style={{ color: "#9ca3af" }}>{t("crypto.defaultPct", { pct: (commissionRate * 100).toFixed(2) })}</span></span>
          <input style={input} placeholder={t("crypto.placeholderZero")} value={commissionCop}
            onChange={e => { setCommissionTouched(true); setCommissionCop(formatCopInput(e.target.value)); }} />
        </div>
        <div>
          <span style={label}>{t("crypto.copReceivedLabel")}</span>
          <input style={input} placeholder={t("crypto.placeholderCopAmount")} value={copReceived}
            onChange={e => { setCopReceivedTouched(true); setCopReceived(formatCopInput(e.target.value)); }} />
        </div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <span style={label}>{t("crypto.colNotes")}</span>
        <input style={input} placeholder={t("crypto.optional")} value={notes} onChange={e => setNotes(e.target.value)} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: "#374151", cursor: "pointer" }}>
          <input type="checkbox" checked={isExpense} onChange={e => setIsExpense(e.target.checked)} />
          {t("crypto.isExpenseLabel")} <span style={{ color: "#9ca3af" }}>{t("crypto.isExpenseNote")}</span>
        </label>
      </div>
      {usdwExceedsAvailable && (
        <div style={{ fontSize: 12, color: "#dc2626", marginBottom: 12 }}>
          {t("crypto.onlyAvailablePrefix")} {<Money amount={availableUsdw} currency="USDW" />} {t("crypto.onlyAvailableSuffix")}
        </div>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={handleSubmit}
          style={{ ...btn("#dc2626"), opacity: usdwExceedsAvailable ? 0.5 : 1, cursor: usdwExceedsAvailable ? "not-allowed" : "pointer" }}
          disabled={loading || usdwExceedsAvailable}
        >{loading ? t("crypto.saving") : t("crypto.save")}</button>
        <button onClick={onCancel} style={ghost}>{t("crypto.cancel")}</button>
      </div>
    </div>
  );
}

function BtcPurchaseForm({ onSave, onCancel, loading, commissionRate, availableUsdw }: {
  onSave: (data: { date: string; usdwAmount: number; commissionUsdw: number; btcPriceUsdw: number; btcAmount: number; notes?: string }) => void;
  onCancel: () => void;
  loading: boolean;
  commissionRate: number;
  availableUsdw: number;
}) {
  const { t } = useTranslation();
  const [date, setDate] = useState(todayInput());
  const [usdwAmount, setUsdwAmount] = useState("");
  const [commissionUsdw, setCommissionUsdw] = useState("0");
  const [commissionTouched, setCommissionTouched] = useState(false);
  const [btcPriceUsdw, setBtcPriceUsdw] = useState("");
  const [btcAmount, setBtcAmount] = useState("");
  // Tracks which of price/received the user is driving, so the other one is the derived field.
  const [lastEdited, setLastEdited] = useState<"price" | "received" | null>(null);

  // Net USDW actually converted to BTC (the commission is taken off the top).
  function netUsdw(usdwStr: string, commStr: string): number {
    const usdw = Number(usdwStr) || 0;
    const comm = Number(commStr) || 0;
    return Math.max(usdw - comm, 0);
  }

  function handleUsdwAmountChange(raw: string) {
    setUsdwAmount(raw);
    let nextCommission = commissionUsdw;
    if (!commissionTouched) {
      const usdw = Number(raw);
      nextCommission = usdw > 0 ? (usdw * commissionRate).toFixed(4) : "0";
      setCommissionUsdw(nextCommission);
    }
    const net = netUsdw(raw, nextCommission);
    if (lastEdited === "price") {
      const price = Number(btcPriceUsdw);
      if (net > 0 && price > 0) setBtcAmount((net / price).toFixed(8));
    } else if (lastEdited === "received") {
      const received = Number(btcAmount);
      if (net > 0 && received > 0) setBtcPriceUsdw((net / received).toFixed(2));
    }
  }

  function handleCommissionChange(raw: string) {
    setCommissionTouched(true);
    setCommissionUsdw(raw);
    const net = netUsdw(usdwAmount, raw);
    if (lastEdited === "price") {
      const price = Number(btcPriceUsdw);
      if (net > 0 && price > 0) setBtcAmount((net / price).toFixed(8));
    } else if (lastEdited === "received") {
      const received = Number(btcAmount);
      if (net > 0 && received > 0) setBtcPriceUsdw((net / received).toFixed(2));
    }
  }

  function handlePriceChange(raw: string) {
    setBtcPriceUsdw(raw);
    setLastEdited("price");
    const net = netUsdw(usdwAmount, commissionUsdw);
    const price = Number(raw);
    if (net > 0 && price > 0) setBtcAmount((net / price).toFixed(8));
  }

  function handleReceivedChange(raw: string) {
    setBtcAmount(raw);
    setLastEdited("received");
    const net = netUsdw(usdwAmount, commissionUsdw);
    const received = Number(raw);
    if (net > 0 && received > 0) setBtcPriceUsdw((net / received).toFixed(2));
  }

  const usdwExceedsAvailable = Number(usdwAmount) > availableUsdw;

  function handleSubmit() {
    const usdw = Number(usdwAmount);
    const comm = Number(commissionUsdw) || 0;
    const price = Number(btcPriceUsdw);
    const btc = Number(btcAmount);
    if (!date || !usdw || !price || !btc || usdwExceedsAvailable) return;
    onSave({ date, usdwAmount: usdw, commissionUsdw: comm, btcPriceUsdw: price, btcAmount: btc });
  }

  return (
    <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
        <div>
          <span style={label}>{t("crypto.colDate")}</span>
          <input style={input} type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.usdwInTotal")} <span style={{ color: "#9ca3af" }}>{t("crypto.availableLabel")} {<Money amount={availableUsdw} currency="USDW" />}</span></span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderUsdwAmount")} value={usdwAmount} onChange={e => handleUsdwAmountChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.commissionUsdwLabel")} <span style={{ color: "#9ca3af" }}>{t("crypto.defaultPct", { pct: (commissionRate * 100).toFixed(2) })}</span></span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderZero")} value={commissionUsdw}
            onChange={e => handleCommissionChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.btcPriceUsdwLabel")}</span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderBtcPrice")} value={btcPriceUsdw} onChange={e => handlePriceChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.colBtcReceived")}</span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderBtcReceived")} value={btcAmount} onChange={e => handleReceivedChange(e.target.value)} />
        </div>
      </div>
      {usdwExceedsAvailable && (
        <div style={{ fontSize: 12, color: "#dc2626", marginBottom: 12 }}>
          {t("crypto.onlyAvailablePrefix")} {<Money amount={availableUsdw} currency="USDW" />} {t("crypto.onlyAvailableSuffix")}
        </div>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={handleSubmit}
          style={{ ...btn(), opacity: usdwExceedsAvailable ? 0.5 : 1, cursor: usdwExceedsAvailable ? "not-allowed" : "pointer" }}
          disabled={loading || usdwExceedsAvailable}
        >{loading ? t("crypto.saving") : t("crypto.save")}</button>
        <button onClick={onCancel} style={ghost}>{t("crypto.cancel")}</button>
      </div>
    </div>
  );
}

function SolPurchaseForm({ onSave, onCancel, loading, commissionRate, availableUsdw }: {
  onSave: (data: { date: string; usdwAmount: number; commissionUsdw: number; solPriceUsdw: number; solAmount: number; notes?: string }) => void;
  onCancel: () => void;
  loading: boolean;
  commissionRate: number;
  availableUsdw: number;
}) {
  const { t } = useTranslation();
  const [date, setDate] = useState(todayInput());
  const [usdwAmount, setUsdwAmount] = useState("");
  const [commissionUsdw, setCommissionUsdw] = useState("0");
  const [commissionTouched, setCommissionTouched] = useState(false);
  const [solPriceUsdw, setSolPriceUsdw] = useState("");
  const [solAmount, setSolAmount] = useState("");
  // Tracks which of price/received the user is driving, so the other one is the derived field.
  const [lastEdited, setLastEdited] = useState<"price" | "received" | null>(null);

  // Net USDW actually converted to SOL (the commission is taken off the top).
  function netUsdw(usdwStr: string, commStr: string): number {
    const usdw = Number(usdwStr) || 0;
    const comm = Number(commStr) || 0;
    return Math.max(usdw - comm, 0);
  }

  function handleUsdwAmountChange(raw: string) {
    setUsdwAmount(raw);
    let nextCommission = commissionUsdw;
    if (!commissionTouched) {
      const usdw = Number(raw);
      nextCommission = usdw > 0 ? (usdw * commissionRate).toFixed(4) : "0";
      setCommissionUsdw(nextCommission);
    }
    const net = netUsdw(raw, nextCommission);
    if (lastEdited === "price") {
      const price = Number(solPriceUsdw);
      if (net > 0 && price > 0) setSolAmount((net / price).toFixed(8));
    } else if (lastEdited === "received") {
      const received = Number(solAmount);
      if (net > 0 && received > 0) setSolPriceUsdw((net / received).toFixed(2));
    }
  }

  function handleCommissionChange(raw: string) {
    setCommissionTouched(true);
    setCommissionUsdw(raw);
    const net = netUsdw(usdwAmount, raw);
    if (lastEdited === "price") {
      const price = Number(solPriceUsdw);
      if (net > 0 && price > 0) setSolAmount((net / price).toFixed(8));
    } else if (lastEdited === "received") {
      const received = Number(solAmount);
      if (net > 0 && received > 0) setSolPriceUsdw((net / received).toFixed(2));
    }
  }

  function handlePriceChange(raw: string) {
    setSolPriceUsdw(raw);
    setLastEdited("price");
    const net = netUsdw(usdwAmount, commissionUsdw);
    const price = Number(raw);
    if (net > 0 && price > 0) setSolAmount((net / price).toFixed(8));
  }

  function handleReceivedChange(raw: string) {
    setSolAmount(raw);
    setLastEdited("received");
    const net = netUsdw(usdwAmount, commissionUsdw);
    const received = Number(raw);
    if (net > 0 && received > 0) setSolPriceUsdw((net / received).toFixed(2));
  }

  const usdwExceedsAvailable = Number(usdwAmount) > availableUsdw;

  function handleSubmit() {
    const usdw = Number(usdwAmount);
    const comm = Number(commissionUsdw) || 0;
    const price = Number(solPriceUsdw);
    const sol = Number(solAmount);
    if (!date || !usdw || !price || !sol || usdwExceedsAvailable) return;
    onSave({ date, usdwAmount: usdw, commissionUsdw: comm, solPriceUsdw: price, solAmount: sol });
  }

  return (
    <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
        <div>
          <span style={label}>{t("crypto.colDate")}</span>
          <input style={input} type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.usdwInTotal")} <span style={{ color: "#9ca3af" }}>{t("crypto.availableLabel")} {<Money amount={availableUsdw} currency="USDW" />}</span></span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderUsdwAmount")} value={usdwAmount} onChange={e => handleUsdwAmountChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.commissionUsdwLabel")} <span style={{ color: "#9ca3af" }}>{t("crypto.defaultPct", { pct: (commissionRate * 100).toFixed(2) })}</span></span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderZero")} value={commissionUsdw}
            onChange={e => handleCommissionChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.solPriceUsdwLabel")}</span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderSolPrice")} value={solPriceUsdw} onChange={e => handlePriceChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.colSolReceived")}</span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderSolReceived")} value={solAmount} onChange={e => handleReceivedChange(e.target.value)} />
        </div>
      </div>
      {usdwExceedsAvailable && (
        <div style={{ fontSize: 12, color: "#dc2626", marginBottom: 12 }}>
          {t("crypto.onlyAvailablePrefix")} {<Money amount={availableUsdw} currency="USDW" />} {t("crypto.onlyAvailableSuffix")}
        </div>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={handleSubmit}
          style={{ ...btn(), opacity: usdwExceedsAvailable ? 0.5 : 1, cursor: usdwExceedsAvailable ? "not-allowed" : "pointer" }}
          disabled={loading || usdwExceedsAvailable}
        >{loading ? t("crypto.saving") : t("crypto.save")}</button>
        <button onClick={onCancel} style={ghost}>{t("crypto.cancel")}</button>
      </div>
    </div>
  );
}

function BtcSaleForm({ onSave, onCancel, loading, availableBtc, commissionRate }: {
  onSave: (data: { date: string; btcAmount: number; commissionUsdw: number; btcPriceUsdw: number; usdwReceived: number; notes?: string }) => void;
  onCancel: () => void;
  loading: boolean;
  availableBtc: number;
  commissionRate: number;
}) {
  const { t } = useTranslation();
  const [date, setDate] = useState(todayInput());
  const [btcAmount, setBtcAmount] = useState("");
  const [commissionUsdw, setCommissionUsdw] = useState("0");
  const [commissionTouched, setCommissionTouched] = useState(false);
  const [btcPriceUsdw, setBtcPriceUsdw] = useState("");
  const [usdwReceived, setUsdwReceived] = useState("");
  // Tracks which of price/received the user is driving, so the other one is the derived field.
  const [lastEdited, setLastEdited] = useState<"price" | "received" | null>(null);

  function grossUsdw(amountStr: string, priceStr: string): number {
    return (Number(amountStr) || 0) * (Number(priceStr) || 0);
  }

  function handleAmountChange(raw: string) {
    setBtcAmount(raw);
    let nextCommission = commissionUsdw;
    if (!commissionTouched) {
      const gross = grossUsdw(raw, btcPriceUsdw);
      nextCommission = gross > 0 ? (gross * commissionRate).toFixed(4) : "0";
      setCommissionUsdw(nextCommission);
    }
    const comm = Number(nextCommission) || 0;
    if (lastEdited === "price") {
      const gross = grossUsdw(raw, btcPriceUsdw);
      if (gross > 0) setUsdwReceived(Math.max(gross - comm, 0).toFixed(2));
    } else if (lastEdited === "received") {
      const amt = Number(raw);
      const received = Number(usdwReceived);
      if (amt > 0 && received > 0) setBtcPriceUsdw(((received + comm) / amt).toFixed(2));
    }
  }

  function handleCommissionChange(raw: string) {
    setCommissionTouched(true);
    setCommissionUsdw(raw);
    const comm = Number(raw) || 0;
    if (lastEdited === "price") {
      const gross = grossUsdw(btcAmount, btcPriceUsdw);
      if (gross > 0) setUsdwReceived(Math.max(gross - comm, 0).toFixed(2));
    } else if (lastEdited === "received") {
      const amt = Number(btcAmount);
      const received = Number(usdwReceived);
      if (amt > 0 && received > 0) setBtcPriceUsdw(((received + comm) / amt).toFixed(2));
    }
  }

  function handlePriceChange(raw: string) {
    setBtcPriceUsdw(raw);
    setLastEdited("price");
    let nextCommission = commissionUsdw;
    if (!commissionTouched) {
      const gross = grossUsdw(btcAmount, raw);
      nextCommission = gross > 0 ? (gross * commissionRate).toFixed(4) : "0";
      setCommissionUsdw(nextCommission);
    }
    const comm = Number(nextCommission) || 0;
    const gross = grossUsdw(btcAmount, raw);
    if (gross > 0) setUsdwReceived(Math.max(gross - comm, 0).toFixed(2));
  }

  function handleReceivedChange(raw: string) {
    setUsdwReceived(raw);
    setLastEdited("received");
    const amt = Number(btcAmount);
    const comm = Number(commissionUsdw) || 0;
    const received = Number(raw);
    if (amt > 0 && received > 0) setBtcPriceUsdw(((received + comm) / amt).toFixed(2));
  }

  const btcExceedsAvailable = Number(btcAmount) > availableBtc;

  function handleSubmit() {
    const amt = Number(btcAmount);
    const comm = Number(commissionUsdw) || 0;
    const price = Number(btcPriceUsdw);
    const received = Number(usdwReceived);
    if (!date || !amt || !price || !received || btcExceedsAvailable) return;
    onSave({ date, btcAmount: amt, commissionUsdw: comm, btcPriceUsdw: price, usdwReceived: received });
  }

  return (
    <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
        <div>
          <span style={label}>{t("crypto.colDate")}</span>
          <input style={input} type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.btcAmountToSellLabel")} <span style={{ color: "#9ca3af" }}>{t("crypto.availableLabel")} {<Money amount={availableBtc} currency="BTC" />}</span></span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderBtcReceived")} value={btcAmount} onChange={e => handleAmountChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.commissionUsdwLabel")} <span style={{ color: "#9ca3af" }}>{t("crypto.defaultPct", { pct: (commissionRate * 100).toFixed(2) })}</span></span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderZero")} value={commissionUsdw} onChange={e => handleCommissionChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.btcPriceUsdwLabel")}</span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderBtcPrice")} value={btcPriceUsdw} onChange={e => handlePriceChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.usdwReceivedLabel")}</span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderUsdwAmount")} value={usdwReceived} onChange={e => handleReceivedChange(e.target.value)} />
        </div>
      </div>
      {btcExceedsAvailable && (
        <div style={{ fontSize: 12, color: "#dc2626", marginBottom: 12 }}>
          {t("crypto.onlyAvailablePrefix")} {<Money amount={availableBtc} currency="BTC" />} {t("crypto.onlyAvailableSuffix")}
        </div>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={handleSubmit}
          style={{ ...btn("#dc2626"), opacity: btcExceedsAvailable ? 0.5 : 1, cursor: btcExceedsAvailable ? "not-allowed" : "pointer" }}
          disabled={loading || btcExceedsAvailable}
        >{loading ? t("crypto.saving") : t("crypto.save")}</button>
        <button onClick={onCancel} style={ghost}>{t("crypto.cancel")}</button>
      </div>
    </div>
  );
}

function SolSaleForm({ onSave, onCancel, loading, availableSol, commissionRate }: {
  onSave: (data: { date: string; solAmount: number; commissionUsdw: number; solPriceUsdw: number; usdwReceived: number; notes?: string }) => void;
  onCancel: () => void;
  loading: boolean;
  availableSol: number;
  commissionRate: number;
}) {
  const { t } = useTranslation();
  const [date, setDate] = useState(todayInput());
  const [solAmount, setSolAmount] = useState("");
  const [commissionUsdw, setCommissionUsdw] = useState("0");
  const [commissionTouched, setCommissionTouched] = useState(false);
  const [solPriceUsdw, setSolPriceUsdw] = useState("");
  const [usdwReceived, setUsdwReceived] = useState("");
  const [lastEdited, setLastEdited] = useState<"price" | "received" | null>(null);

  function grossUsdw(amountStr: string, priceStr: string): number {
    return (Number(amountStr) || 0) * (Number(priceStr) || 0);
  }

  function handleAmountChange(raw: string) {
    setSolAmount(raw);
    let nextCommission = commissionUsdw;
    if (!commissionTouched) {
      const gross = grossUsdw(raw, solPriceUsdw);
      nextCommission = gross > 0 ? (gross * commissionRate).toFixed(4) : "0";
      setCommissionUsdw(nextCommission);
    }
    const comm = Number(nextCommission) || 0;
    if (lastEdited === "price") {
      const gross = grossUsdw(raw, solPriceUsdw);
      if (gross > 0) setUsdwReceived(Math.max(gross - comm, 0).toFixed(2));
    } else if (lastEdited === "received") {
      const amt = Number(raw);
      const received = Number(usdwReceived);
      if (amt > 0 && received > 0) setSolPriceUsdw(((received + comm) / amt).toFixed(2));
    }
  }

  function handleCommissionChange(raw: string) {
    setCommissionTouched(true);
    setCommissionUsdw(raw);
    const comm = Number(raw) || 0;
    if (lastEdited === "price") {
      const gross = grossUsdw(solAmount, solPriceUsdw);
      if (gross > 0) setUsdwReceived(Math.max(gross - comm, 0).toFixed(2));
    } else if (lastEdited === "received") {
      const amt = Number(solAmount);
      const received = Number(usdwReceived);
      if (amt > 0 && received > 0) setSolPriceUsdw(((received + comm) / amt).toFixed(2));
    }
  }

  function handlePriceChange(raw: string) {
    setSolPriceUsdw(raw);
    setLastEdited("price");
    let nextCommission = commissionUsdw;
    if (!commissionTouched) {
      const gross = grossUsdw(solAmount, raw);
      nextCommission = gross > 0 ? (gross * commissionRate).toFixed(4) : "0";
      setCommissionUsdw(nextCommission);
    }
    const comm = Number(nextCommission) || 0;
    const gross = grossUsdw(solAmount, raw);
    if (gross > 0) setUsdwReceived(Math.max(gross - comm, 0).toFixed(2));
  }

  function handleReceivedChange(raw: string) {
    setUsdwReceived(raw);
    setLastEdited("received");
    const amt = Number(solAmount);
    const comm = Number(commissionUsdw) || 0;
    const received = Number(raw);
    if (amt > 0 && received > 0) setSolPriceUsdw(((received + comm) / amt).toFixed(2));
  }

  const solExceedsAvailable = Number(solAmount) > availableSol;

  function handleSubmit() {
    const amt = Number(solAmount);
    const comm = Number(commissionUsdw) || 0;
    const price = Number(solPriceUsdw);
    const received = Number(usdwReceived);
    if (!date || !amt || !price || !received || solExceedsAvailable) return;
    onSave({ date, solAmount: amt, commissionUsdw: comm, solPriceUsdw: price, usdwReceived: received });
  }

  return (
    <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
        <div>
          <span style={label}>{t("crypto.colDate")}</span>
          <input style={input} type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.solAmountToSellLabel")} <span style={{ color: "#9ca3af" }}>{t("crypto.availableLabel")} {<Money amount={availableSol} currency="SOL" />}</span></span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderSolReceived")} value={solAmount} onChange={e => handleAmountChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.commissionUsdwLabel")} <span style={{ color: "#9ca3af" }}>{t("crypto.defaultPct", { pct: (commissionRate * 100).toFixed(2) })}</span></span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderZero")} value={commissionUsdw} onChange={e => handleCommissionChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.solPriceUsdwLabel")}</span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderSolPrice")} value={solPriceUsdw} onChange={e => handlePriceChange(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.usdwReceivedLabel")}</span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderUsdwAmount")} value={usdwReceived} onChange={e => handleReceivedChange(e.target.value)} />
        </div>
      </div>
      {solExceedsAvailable && (
        <div style={{ fontSize: 12, color: "#dc2626", marginBottom: 12 }}>
          {t("crypto.onlyAvailablePrefix")} {<Money amount={availableSol} currency="SOL" />} {t("crypto.onlyAvailableSuffix")}
        </div>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={handleSubmit}
          style={{ ...btn("#dc2626"), opacity: solExceedsAvailable ? 0.5 : 1, cursor: solExceedsAvailable ? "not-allowed" : "pointer" }}
          disabled={loading || solExceedsAvailable}
        >{loading ? t("crypto.saving") : t("crypto.save")}</button>
        <button onClick={onCancel} style={ghost}>{t("crypto.cancel")}</button>
      </div>
    </div>
  );
}

function SnapshotForm({ onSave, onCancel, loading }: {
  onSave: (data: { day: number; month: number; year: number; usdCopRate: number; btcPriceUsd: number; solPriceUsd: number; usdwBalance?: number; btcBalance?: number; solBalance?: number }) => void;
  onCancel: () => void;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const [date, setDate] = useState(todayInput());
  const [usdCopRate, setUsdCopRate] = useState("");
  const [btcPriceUsd, setBtcPriceUsd] = useState("");
  const [solPriceUsd, setSolPriceUsd] = useState("");
  const [usdwBalance, setUsdwBalance] = useState("");
  const [btcBalance, setBtcBalance] = useState("");
  const [solBalance, setSolBalance] = useState("");
  const fetchLiveRatesMut = useFetchLiveCryptoRates();

  function handleFetchLiveRates() {
    fetchLiveRatesMut.mutate(undefined, {
      onSuccess: data => {
        setUsdCopRate(formatCopInput(String(data.usdCopRate).replace(".", ",")));
        setBtcPriceUsd(String(data.btcPriceUsd));
        setSolPriceUsd(String(data.solPriceUsd));
      },
    });
  }

  function handleSubmit() {
    const rate = parse(usdCopRate);
    const btcPrice = Number(btcPriceUsd);
    const solPrice = Number(solPriceUsd) || 0;
    if (!date || !rate || !btcPrice) return;
    const [y, m, d] = date.split("-").map(Number);
    const balance = usdwBalance.trim() ? Number(usdwBalance) : undefined;
    const btcBal = btcBalance.trim() ? Number(btcBalance) : undefined;
    const solBal = solBalance.trim() ? Number(solBalance) : undefined;
    onSave({ day: d, month: m, year: y, usdCopRate: rate, btcPriceUsd: btcPrice, solPriceUsd: solPrice, usdwBalance: balance, btcBalance: btcBal, solBalance: solBal });
  }

  return (
    <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: 12 }}>
      <div style={{ marginBottom: 12 }}>
        <button onClick={handleFetchLiveRates} style={ghost} disabled={fetchLiveRatesMut.isPending}>
          {fetchLiveRatesMut.isPending ? t("crypto.fetchingLiveRates") : t("crypto.fetchLiveRates")}
        </button>
        {fetchLiveRatesMut.isError && (
          <div style={{ color: "#dc2626", fontSize: 12, marginTop: 6 }}>{t("crypto.fetchLiveRatesFailed")}</div>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginBottom: 12 }}>
        <div>
          <span style={label}>{t("crypto.colDate")}</span>
          <input style={input} type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.usdCopRateLabel")}</span>
          <input style={input} placeholder={t("crypto.placeholderUsdCopRate")} value={usdCopRate}
            onChange={e => setUsdCopRate(formatCopInput(e.target.value))} />
        </div>
        <div>
          <span style={label}>{t("crypto.btcPriceUsdLabel")}</span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderBtcPrice")} value={btcPriceUsd} onChange={e => setBtcPriceUsd(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.solPriceUsdLabel")}</span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderSolPrice")} value={solPriceUsd} onChange={e => setSolPriceUsd(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.colUsdwBalance")} <span style={{ color: "#9ca3af" }}>{t("crypto.usdwBalanceNote")}</span></span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderUsdwBalance")} value={usdwBalance} onChange={e => setUsdwBalance(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.colBtcBalance")} <span style={{ color: "#9ca3af" }}>{t("crypto.usdwBalanceNote")}</span></span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderBtcBalance")} value={btcBalance} onChange={e => setBtcBalance(e.target.value)} />
        </div>
        <div>
          <span style={label}>{t("crypto.colSolBalance")} <span style={{ color: "#9ca3af" }}>{t("crypto.usdwBalanceNote")}</span></span>
          <input style={input} type="number" step="any" placeholder={t("crypto.placeholderSolBalance")} value={solBalance} onChange={e => setSolBalance(e.target.value)} />
        </div>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={handleSubmit} style={btn()} disabled={loading}>{loading ? t("crypto.saving") : t("crypto.save")}</button>
        <button onClick={onCancel} style={ghost}>{t("crypto.cancel")}</button>
      </div>
    </div>
  );
}
