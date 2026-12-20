/** Parses a fund-investment-app screenshot ("Mi inversión" detail screen) into the fund's name
 * and current value. Free, local (OCR via tesseract.js) — same approach as the Wenia/Davivienda
 * importers. The screen always shows the fund name on its own line, immediately followed by the
 * current value as "$ <amount>" on the next line. */

import { parse } from "./formatters";

export interface ParsedFundSnapshot {
  fundName: string;
  currentValue: number;
}

const AMOUNT_LINE_RE = /^\$\s*([\d.,]+)$/;

export function parseFundSnapshot(text: string): ParsedFundSnapshot | null {
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const amountIdx = lines.findIndex(l => AMOUNT_LINE_RE.test(l));
  if (amountIdx <= 0) return null;

  const amountMatch = lines[amountIdx].match(AMOUNT_LINE_RE);
  if (!amountMatch) return null;

  const fundName = lines[amountIdx - 1];
  const currentValue = parse(amountMatch[1]);
  if (!fundName || !(currentValue > 0)) return null;

  return { fundName, currentValue };
}
