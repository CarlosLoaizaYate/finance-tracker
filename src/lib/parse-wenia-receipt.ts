/** Parses a Wenia "Transacción exitosa" receipt screenshot (OCR'd text) into a crypto purchase
 * or sale record. Free, local (OCR runs via tesseract.js, no external API calls) — mirrors the
 * Davivienda statement parser's approach for the mortgage import feature.
 *
 * Wenia receipts always show a destination amount ("Recibiste"/"Monto de destino"), an origin
 * amount ("Monto de origen") and a price, each tagged with its own currency symbol. Which pair of
 * symbols appears (USDW↔BTC, USDW↔SOL, COP↔USDW) determines which of our six transaction kinds
 * this is — buying an asset spends USDW/COP into it, selling returns USDW/COP from it. */

import { parse } from "./formatters";

export type ParsedWeniaReceipt =
  // `estimated` is set when copAmount/copReceived came from a live rate fetched at import time
  // rather than a value printed on the receipt itself (see "usdw-spend"/"usdw-buy-nocop" below) —
  // the UI lets you correct it if you're importing well after the fact, when today's rate no
  // longer reflects that date's.
  | { kind: "usdw-purchase"; date: string; receiptNumber: string; copAmount: number; commissionCop: number; usdwAmount: number; estimated?: boolean }
  | { kind: "usdw-sale"; date: string; receiptNumber: string; usdwAmount: number; commissionCop: number; copReceived: number; estimated?: boolean }
  | { kind: "btc-purchase"; date: string; receiptNumber: string; usdwAmount: number; commissionUsdw: number; btcPriceUsdw: number; btcAmount: number }
  | { kind: "btc-sale"; date: string; receiptNumber: string; btcAmount: number; commissionUsdw: number; btcPriceUsdw: number; usdwReceived: number }
  | { kind: "sol-purchase"; date: string; receiptNumber: string; usdwAmount: number; commissionUsdw: number; solPriceUsdw: number; solAmount: number }
  | { kind: "sol-sale"; date: string; receiptNumber: string; solAmount: number; commissionUsdw: number; solPriceUsdw: number; usdwReceived: number }
  // A direct USDW spend (e.g. paying for a Wenia Card top-up) — no asset is received in exchange,
  // so unlike the others there's no price on the receipt to value it with. The API route resolves
  // this into a usdw-sale using a live USD/COP rate before it reaches the client.
  | { kind: "usdw-spend"; date: string; receiptNumber: string; usdwAmount: number; commissionUsdw: number }
  // A USDW purchase receipt that only shows "Compraste X USDW" / "Comisión 0 COP" — no COP amount
  // at all. The API route resolves this into a usdw-purchase the same way as usdw-spend above.
  | { kind: "usdw-buy-nocop"; date: string; receiptNumber: string; usdwAmount: number; commissionCop: number };

interface AmountMatch { amount: number; symbol: string }

// "COPW" (seen on some receipts, apparently Wenia's own internal token for pesos) is treated as
// plain COP — it has to come before "COP" in the alternation or the regex stops at "COP" and
// never captures the trailing "W", which would still work by accident (the "W" is just left
// over in the string, unmatched) but this way the symbol itself comes out normalized.
const SYMBOL_RE = "(USDW|BTC|SOL|COPW|COP)";

function normalizeSymbol(raw: string): string {
  const upper = raw.toUpperCase();
  return upper === "COPW" ? "COP" : upper;
}

function amountAfter(text: string, label: string, window = 60): AmountMatch | null {
  const idx = text.search(label);
  if (idx === -1) return null;
  const slice = text.slice(idx, idx + window);
  const m = slice.match(new RegExp(`([\\d.,]+)\\s*${SYMBOL_RE}`, "i"));
  if (!m) return null;
  return { amount: parse(m[1]), symbol: normalizeSymbol(m[2]) };
}

export function parseWeniaReceipt(text: string): ParsedWeniaReceipt | null {
  if (!/Transacci[oó]n exitosa/i.test(text)) return null;

  // The receipt number is numeric on an exchange receipt, but alphanumeric (e.g.
  // "ctx-3NF3EvggXaVYtAhWegCXxrEKBkT") on a card-purchase one — accept either.
  const receiptMatch = text.match(/Comprobante\s*N[°ºo*]?\s*([A-Za-z0-9-]+)/i);
  const dateMatch = text.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!receiptMatch || !dateMatch) return null;
  const receiptNumber = receiptMatch[1];
  const date = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;

  const commission = amountAfter(text, "Comisi[oó]n");
  const commissionIn = (symbol: string) => (commission && commission.symbol === symbol ? commission.amount : 0);
  // On a BTC/SOL exchange, Wenia always charges the fee in the crypto asset itself (BTC or SOL),
  // never in USDW — converting it at the receipt's own price gives its USDW-equivalent cost, so
  // it isn't silently dropped as 0 just because it wasn't denominated in USDW.
  const commissionAsUsdw = (assetSymbol: string, price: AmountMatch): number => {
    if (!commission) return 0;
    if (commission.symbol === "USDW") return commission.amount;
    if (commission.symbol === assetSymbol) return commission.amount * price.amount;
    return 0;
  };

  // A "Compra Wenia Card" receipt just spends USDW directly — no asset is received in exchange, so
  // none of the origin/destination/price fields below apply.
  if (/Compra Wenia Card/i.test(text)) {
    const spent = amountAfter(text, "Monto vendido") ?? amountAfter(text, "Criptoactivos usados");
    if (!spent) return null;
    return { kind: "usdw-spend", date, receiptNumber, usdwAmount: spent.amount, commissionUsdw: commissionIn("USDW") };
  }

  // A plain "Compraste X USDW" receipt (no "Recibiste"/"Monto de origen"/"Precio" at all) — a
  // simpler USDW-purchase layout that never shows the COP amount paid.
  if (/^Compraste$/im.test(text)) {
    const bought = amountAfter(text, "Monto total") ?? amountAfter(text, "Compraste");
    if (!bought) return null;
    return { kind: "usdw-buy-nocop", date, receiptNumber, usdwAmount: bought.amount, commissionCop: commissionIn("COP") };
  }

  // "Recibiste" is sometimes on its own line before the amount (vs. "Monto de destino", which is
  // always inline) — give it a wider window to still catch the amount below it.
  const received = amountAfter(text, "Recibiste", 40) ?? amountAfter(text, "Monto de destino");
  const origin = amountAfter(text, "Monto de origen");
  const price = amountAfter(text, "Precio");
  if (!received || !origin || !price) return null;

  if (origin.symbol === "USDW" && received.symbol === "BTC") {
    return { kind: "btc-purchase", date, receiptNumber, usdwAmount: origin.amount, commissionUsdw: commissionAsUsdw("BTC", price), btcPriceUsdw: price.amount, btcAmount: received.amount };
  }
  if (origin.symbol === "USDW" && received.symbol === "SOL") {
    return { kind: "sol-purchase", date, receiptNumber, usdwAmount: origin.amount, commissionUsdw: commissionAsUsdw("SOL", price), solPriceUsdw: price.amount, solAmount: received.amount };
  }
  if (origin.symbol === "BTC" && received.symbol === "USDW") {
    return { kind: "btc-sale", date, receiptNumber, btcAmount: origin.amount, commissionUsdw: commissionAsUsdw("BTC", price), btcPriceUsdw: price.amount, usdwReceived: received.amount };
  }
  if (origin.symbol === "SOL" && received.symbol === "USDW") {
    return { kind: "sol-sale", date, receiptNumber, solAmount: origin.amount, commissionUsdw: commissionAsUsdw("SOL", price), solPriceUsdw: price.amount, usdwReceived: received.amount };
  }
  if (origin.symbol === "COP" && received.symbol === "USDW") {
    return { kind: "usdw-purchase", date, receiptNumber, copAmount: origin.amount, commissionCop: commissionIn("COP"), usdwAmount: received.amount };
  }
  if (origin.symbol === "USDW" && received.symbol === "COP") {
    return { kind: "usdw-sale", date, receiptNumber, usdwAmount: origin.amount, commissionCop: commissionIn("COP"), copReceived: received.amount };
  }
  return null;
}
