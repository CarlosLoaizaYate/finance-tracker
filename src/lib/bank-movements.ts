import type { ExpenseItem, ExpenseRecord } from "@/hooks/use-finance-data";

export interface Movement {
  date: string; // ISO yyyy-mm-dd
  description: string;
  amount: number; // COP, always positive
}

export interface ParsedMovements {
  expenses: Movement[];
  /** Deposits and refunds, left out because only expenses are imported. */
  incomeCount: number;
  /** Rows that look like a movement but couldn't be read in full. */
  unreadable: string[];
}

const MONTHS: Record<string, number> = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12,
};

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Day-first dates, as Colombian banks write them: 15/12/2026, 15-12-26, 15 dic 2026, 2026-12-15. */
export function parseMovementDate(raw: string): string | null {
  const text = normalize(raw).replace(/\s+\d{1,2}:\d{2}.*$/, ""); // drop a trailing time
  let y: number, m: number, d: number;
  let match;
  if ((match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:t.*)?$/))) [y, m, d] = match.slice(1).map(Number);
  else if ((match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/))) [d, m, y] = match.slice(1).map(Number);
  else if ((match = text.match(/^(\d{1,2})[-/. ]*(?:de )?([a-z]{3})[a-z]*\.?[-/. ]*(?:de )?(\d{4}|\d{2})$/))) {
    [d, m, y] = [Number(match[1]), MONTHS[match[2]] ?? 0, Number(match[3])];
  } else return null;
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null; // 31/02, month 13…
  return date.toISOString().slice(0, 10);
}

/** Reads 1.234.567,89 · 1,234,567.89 · $ 45.000 · -45000 · (45.000). A last separator followed by
 * one or two digits is the decimal one; COP amounts always group thousands in threes. */
export function parseMovementAmount(raw: string): number | null {
  const text = raw.replace(/\s|\$|cop/gi, "");
  if (!/^[-+(]?[\d.,]*\d[\d.,]*\)?-?$/.test(text)) return null;
  const negative = /^[-(]|-$/.test(text);
  const digits = text.replace(/[^\d.,]/g, "");
  const decimals = digits.match(/[.,](\d{1,2})$/);
  const whole = (decimals ? digits.slice(0, -decimals[0].length) : digits).replace(/[.,]/g, "");
  const value = Number(`${whole || "0"}.${decimals?.[1] ?? "0"}`);
  return negative ? -value : value;
}

function splitRow(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') {
      if (quoted && line[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted;
    } else if (line[i] === delimiter && !quoted) { cells.push(cell.trim()); cell = ""; }
    else cell += line[i];
  }
  return [...cells, cell.trim()];
}

function findDelimiter(lines: string[]): string {
  if (lines.some((l) => l.includes("\t"))) return "\t"; // rows copied from Excel or a web table
  const count = (d: string) => lines.filter((l) => splitRow(l, d).length >= 3).length;
  return count(";") >= count(",") ? ";" : ",";
}

interface Columns { date?: number; description?: number; debit?: number; credit?: number; amount?: number }

function readHeader(cells: string[]): Columns | null {
  const find = (pattern: RegExp) => {
    const index = cells.findIndex((c) => pattern.test(normalize(c)) && !/saldo|balance/.test(normalize(c)));
    return index === -1 ? undefined : index;
  };
  const columns: Columns = {
    date: find(/^fecha|^date/),
    description: find(/descrip|detalle|concepto|establecimiento|comercio|transaccion|motivo/),
    debit: find(/debito|cargo|retiro|debit/),
    credit: find(/credito|abono|deposito|consignacion|credit/),
    amount: find(/valor|monto|importe|amount/),
  };
  const hasMoney = columns.debit !== undefined || columns.credit !== undefined || columns.amount !== undefined;
  return columns.date !== undefined && hasMoney ? columns : null;
}

/** Reads the rows of a bank or card statement, from a CSV file or pasted from a spreadsheet or the
 * bank's website. No bank-specific layout: columns come from the header when there is one, and are
 * otherwise recognized by their content. */
export function parseMovements(text: string): ParsedMovements {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const delimiter = findDelimiter(lines);
  const rows = lines.map((l) => splitRow(l, delimiter));
  const headerIndex = rows.findIndex((cells) => readHeader(cells) !== null);
  const header: Columns = headerIndex === -1 ? {} : readHeader(rows[headerIndex])!;

  const unreadable: string[] = [];
  const read: { date: string; description: string; signed: number; isIncome?: boolean }[] = [];

  for (const cells of rows.slice(headerIndex + 1)) {
    const dateIndex = header.date ?? cells.findIndex((c) => parseMovementDate(c) !== null);
    const date = parseMovementDate(cells[dateIndex] ?? "");
    if (!date) continue; // titles, totals and blank rows

    const amountIn = (index?: number) => (index === undefined ? null : parseMovementAmount(cells[index] ?? ""));
    let signed: number | null = null;
    let isIncome: boolean | undefined;
    if (header.debit !== undefined || header.credit !== undefined) {
      const debit = Math.abs(amountIn(header.debit) ?? 0);
      const credit = Math.abs(amountIn(header.credit) ?? 0);
      if (debit > 0) [signed, isIncome] = [debit, false];
      else if (credit > 0) [signed, isIncome] = [credit, true];
      else signed = amountIn(header.amount);
    } else if (header.amount !== undefined) {
      signed = amountIn(header.amount);
    } else {
      // Prefer something written as money over a bare number, which may be a reference or branch.
      const candidates = cells.map((c, i) => ({ c, i })).filter(({ c, i }) => i !== dateIndex && !parseMovementDate(c) && parseMovementAmount(c) !== null);
      const chosen = candidates.find(({ c }) => /[$.,-]/.test(c)) ?? candidates.at(-1);
      signed = chosen ? parseMovementAmount(chosen.c) : null;
    }

    const description = (header.description !== undefined ? cells[header.description] : undefined)
      ?? cells.filter((c, i) => i !== dateIndex && /[a-z]/i.test(c) && !parseMovementDate(c) && parseMovementAmount(c) === null)
        .sort((a, b) => b.length - a.length)[0] ?? "";
    if (!signed) { unreadable.push(cells.join(" ").trim()); continue; }
    read.push({ date, description: description.replace(/\s+/g, " "), signed, isIncome });
  }

  // In a single amount column the sign tells spending apart, but only if the bank uses signs at all.
  const usesSigns = read.some((r) => r.isIncome === undefined && r.signed < 0);
  const expenses = read
    .filter((r) => !(r.isIncome ?? (usesSigns && r.signed > 0)))
    .map((r) => ({ date: r.date, description: r.description, amount: Math.round(Math.abs(r.signed)) }))
    .filter((r) => r.amount > 0);
  return { expenses, incomeCount: read.length - expenses.length, unreadable };
}

const DAY = 86_400_000;
/** Card purchases can post a few days after they were made. */
const MAX_DAYS_APART = 3;

const recordTime = (r: ExpenseRecord) => Date.UTC(r.year, r.month, r.day);

/** For each movement, the already saved record it most likely is, or null. A record is matched only
 * once, so of two identical purchases with one already saved, only one is reported. */
export function findRecorded(movements: Movement[], records: ExpenseRecord[]): (ExpenseRecord | null)[] {
  const result: (ExpenseRecord | null)[] = movements.map(() => null);
  const used = new Set<string>();
  // Closest dates first, so an exact match is never taken by a movement from another day.
  for (let apart = 0; apart <= MAX_DAYS_APART; apart++) {
    movements.forEach((movement, i) => {
      if (result[i]) return;
      const match = records.find((r) => !used.has(r.id) && r.realValue === movement.amount
        && Math.abs(recordTime(r) - Date.parse(movement.date)) === apart * DAY);
      if (match) { result[i] = match; used.add(match.id); }
    });
  }
  return result;
}

const words = (text: string) => new Set(normalize(text).split(/[^a-z]+/).filter((w) => w.length >= 4 && !GENERIC.has(w)));
const GENERIC = new Set(["compra", "pago", "pagos", "transferencia", "retiro", "cajero", "bogota", "medellin", "colombia", "internet", "debito", "credito", "para", "tarjeta"]);

/** Suggests an expense item for a description from how similar ones were filed before, or null when
 * nothing resembles it. Item names count too, so "NETFLIX.COM" finds "Netflix" with no history. */
export function suggestItem(description: string, items: ExpenseItem[], records: ExpenseRecord[]): string | null {
  const target = words(description);
  if (target.size === 0) return null;
  const shared = (text: string) => [...words(text)].filter((w) => target.has(w)).length;
  const scores = new Map<string, number>(items.map((item) => [item.id, shared(item.name) * 2]));
  for (const record of records) {
    const score = scores.get(record.itemId);
    if (score !== undefined && record.comment) scores.set(record.itemId, score + shared(record.comment));
  }
  const [best] = [...scores].sort((a, b) => b[1] - a[1]);
  return best && best[1] > 0 ? best[0] : null;
}
