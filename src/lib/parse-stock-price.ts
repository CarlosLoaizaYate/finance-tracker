/** Parses a Trii stock-detail screenshot (OCR'd text) into the current price per share. Free,
 * local OCR — same approach as the other importers this session.
 *
 * The on-screen ticker/logo text OCRs too unreliably to match against a specific stock here (it
 * sits right next to a small logo image), so this only extracts the price — the caller already
 * knows which stock the screenshot is for, since you upload it from that stock's own card. The
 * current price per share is the first "$ <amount>" in the screen, appearing above the daily
 * change and the chart; the "Mi inversión" section further down has its own "$ <amount>" for the
 * total position value, which this intentionally ignores by only taking the first match. */

import { parse } from "./formatters";

export interface ParsedStockPrice {
  pricePerShare: number;
}

export function parseStockPrice(text: string): ParsedStockPrice | null {
  if (!/Mi inversi[oó]n/i.test(text)) return null;

  const match = text.match(/\$\s*([\d.,]+)/);
  if (!match) return null;

  const pricePerShare = parse(match[1]);
  if (!(pricePerShare > 0)) return null;

  return { pricePerShare };
}
