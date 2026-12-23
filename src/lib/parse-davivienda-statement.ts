/** Parses a Davivienda "Extracto Crédito Hipotecario" (the regular monthly mortgage
 * statement — not the multi-year "Histórico de pagos" report, which has a different,
 * much less consistent layout) into the fields our MortgagePayment form needs.
 *
 * This is a free, local, regex-based parser tied to Davivienda's specific wording — it
 * will need updating if the bank changes this template, but costs nothing per import
 * (no external API calls), unlike an LLM-based extraction. */

const MONTHS: Record<string, number> = {
  ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6,
  jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12,
};

export interface ParsedMortgageStatement {
  principalPaid: number;
  interestPaid: number;
  interestCovered: number;
  insurancePaid: number;
  realBalance: number;
  realBalanceDate: string; // ISO yyyy-mm-dd
  previousBalance: number;
  previousBalanceDate: string; // ISO yyyy-mm-dd
  // The date the regular cuota was actually deducted (from the movements table's TRANSFERENCIA
  // row) — not the same as realBalanceDate (the period's cutoff). Usually lands shortly after
  // previousBalanceDate, not near realBalanceDate. Null if the movements table has no such row
  // yet (e.g. the statement was pulled before that cuota posted).
  paymentDate: string | null;
}

function toAmount(raw: string): number {
  // "54,856,739.66" -> 54856739.66 ; also tolerates "54.856.739,66"-style if it ever appears
  const cleaned = raw.replace(/\s/g, "");
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  if (lastComma > lastDot) {
    return parseFloat(cleaned.replace(/\./g, "").replace(",", "."));
  }
  return parseFloat(cleaned.replace(/,/g, ""));
}

/** Parses a "Nov. 15/2026" style date into "2026-11-15". */
function parseSpanishDate(monthAbbrev: string, day: string, year: string): string | null {
  const month = MONTHS[monthAbbrev.trim().toLowerCase().replace(".", "")];
  if (!month) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Matches only amounts shaped like currency (thousands separators + exactly 2 decimals),
// e.g. "54,856,739.66" or "0.00" — deliberately excludes bare numbers like a day "15" or a
// year "2026" that often sit between a label and its actual amount in this statement.
const MONEY_RE = /(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/;

/** Finds the first money amount within `window` characters after the given label, anchored
 * to the label's own position in `text`. */
function amountAfter(text: string, label: string, window = 120): number | null {
  const idx = text.indexOf(label);
  if (idx === -1) return null;
  const slice = text.slice(idx + label.length, idx + label.length + window);
  const m = slice.match(MONEY_RE);
  return m ? toAmount(m[1]) : null;
}

/** Finds the first "Mon. DD/YYYY" date within `window` characters after the label. */
function dateAfter(text: string, label: string, window = 60): string | null {
  const idx = text.indexOf(label);
  if (idx === -1) return null;
  const slice = text.slice(idx + label.length, idx + label.length + window);
  const m = slice.match(/([A-Za-zÁ-úá-ú]{3,4})\.?\s*(\d{1,2})\/(\d{4})/);
  return m ? parseSpanishDate(m[1], m[2], m[3]) : null;
}

/** Finds the regular cuota's own payment date in the movements table, e.g.
 * "18Nov2026 $908,000.00 00786886 TRANSFERENCIA Z" -> "2026-11-18". Distinct from ABONO
 * EXTRAORDI (an extra payment, tracked as its own separate record) and NC COBERTURA (the rate
 * subsidy credit, already reflected in interestCovered) rows that can appear alongside it. */
function paymentDateFromMovements(text: string): string | null {
  const m = text.match(/(\d{1,2})([A-Za-z]{3})(\d{4})\s+\$?[\d.,]+\s+\d+\s+TRANSFERENCIA/i);
  if (!m) return null;
  return parseSpanishDate(m[2], m[1], m[3]);
}

export function parseDaviviendaStatement(text: string): ParsedMortgageStatement | null {
  if (!/Extracto Cr[ée]dito Hipotecario/i.test(text)) return null;

  const insurancePaid = amountAfter(text, "+ Seguros");
  const previousBalance = amountAfter(text, "Saldo Anterior:");
  const previousBalanceDate = dateAfter(text, "Saldo Anterior:");
  const realBalance = amountAfter(text, "Saldo a:");
  const realBalanceDate = dateAfter(text, "Saldo a:");

  // "Intereses Corrientes" appears twice (paid this period, then accrued for next) — the
  // first occurrence, inside "Valores Aplicados en el Periodo", is the one actually paid.
  const interestPaidIdx = text.indexOf("Intereses Corrientes");
  const interestPaid = interestPaidIdx === -1 ? null : amountAfter(text, "Intereses Corrientes");

  const principalPaid = amountAfter(text, "Abonos a Capital");

  // Interest covered by the rate subsidy isn't in the "Valores Aplicados" box — it shows up
  // as its own movement row, e.g. "15Nov2026 $163,757.72 00000001 NC COBERTURA TA".
  const coberturaMatch = text.match(/(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})\s*\d*\s*NC COBERTURA/);
  const interestCovered = coberturaMatch ? toAmount(coberturaMatch[1]) : 0;

  if (principalPaid == null || interestPaid == null || realBalance == null || realBalanceDate == null
    || previousBalance == null || previousBalanceDate == null) {
    return null;
  }

  return {
    principalPaid,
    interestPaid,
    interestCovered,
    insurancePaid: insurancePaid ?? 0,
    realBalance,
    realBalanceDate,
    previousBalance,
    previousBalanceDate,
    paymentDate: paymentDateFromMovements(text),
  };
}
