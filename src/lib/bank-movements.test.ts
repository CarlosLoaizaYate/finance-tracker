import { describe, it, expect } from "vitest";
import type { ExpenseItem, ExpenseRecord } from "@/hooks/use-finance-data";
import { findRecorded, parseMovementAmount, parseMovementDate, parseMovements, suggestItem } from "./bank-movements";

function record(id: string, day: number, realValue: number, overrides: Partial<ExpenseRecord> = {}): ExpenseRecord {
  return { id, day, month: 11, year: 2026, realValue, comment: "", paidWithCard: false, itemId: "x", ...overrides };
}
const item = (id: string, name: string) => ({ id, name }) as ExpenseItem;

describe("cell formats", () => {
  it.each([
    ["15/12/2026", "2026-12-15"], ["5-1-26", "2026-01-05"], ["2026-12-15", "2026-12-15"],
    ["15 dic 2026", "2026-12-15"], ["3 de Agosto de 2026", "2026-08-03"], ["15/12/2026 14:35", "2026-12-15"],
    ["31/02/2026", null], ["12/15/2026", null], ["45.000", null],
  ])("date %s", (raw, expected) => expect(parseMovementDate(raw)).toBe(expected));

  it.each([
    ["1.234.567,89", 1234567.89], ["1,234,567.89", 1234567.89], ["$ 45.000", 45000], ["45,000", 45000],
    ["-45000", -45000], ["(45.000)", -45000], ["45000.00", 45000], ["COP 12.500", 12500], ["Uber", null], ["", null],
  ])("amount %s", (raw, expected) => expect(parseMovementAmount(raw)).toBe(expected));
});

describe("parseMovements", () => {
  it("reads separate debit and credit columns and ignores the running balance", () => {
    const r = parseMovements([
      "Cuenta de ahorros;;;;",
      "Fecha;Descripción;Débito;Crédito;Saldo",
      "01/12/2026;UBER TRIP;18.500,00;0,00;981.500,00",
      "02/12/2026;NOMINA;0,00;5.000.000,00;5.981.500,00",
      ";Total;18.500,00;5.000.000,00;",
    ].join("\n"));
    expect(r).toEqual({ expenses: [{ date: "2026-12-01", description: "UBER TRIP", amount: 18500 }], incomeCount: 1, unreadable: [] });
  });

  it("uses the sign of a single amount column when the bank writes signs", () => {
    const r = parseMovements('Fecha,Concepto,Valor\n2026-12-01,"EXITO, CALLE 80","-120,300"\n2026-12-02,Abono,"50,000"');
    expect(r.expenses).toEqual([{ date: "2026-12-01", description: "EXITO, CALLE 80", amount: 120300 }]);
    expect(r.incomeCount).toBe(1);
  });

  it("takes every row as spending when no amount has a sign, as in a card statement", () => {
    const r = parseMovements("Fecha\tEstablecimiento\tValor\n01/12/2026\tNetflix\t$ 26.900\n03/12/2026\tRappi\t$ 41.000");
    expect(r.expenses.map((e) => e.amount)).toEqual([26900, 41000]);
  });

  it("recognizes columns without a header, not confusing a reference with the amount", () => {
    const r = parseMovements("01/12/2026\t00786886\tDROGUERIA\t$ 32.000\t$ 900.000");
    expect(r.expenses).toEqual([{ date: "2026-12-01", description: "DROGUERIA", amount: 32000 }]);
  });

  it("reports rows it can't read instead of dropping them silently", () => {
    expect(parseMovements("Fecha;Detalle;Valor\n01/12/2026;Algo;n/a").unreadable).toEqual(["01/12/2026 Algo n/a"]);
  });
});

describe("findRecorded", () => {
  const coffee = (date: string) => ({ date, description: "Cafe", amount: 8000 });

  it("reports only as many repeats as there are saved records", () => {
    const found = findRecorded([coffee("2026-12-05"), coffee("2026-12-05")], [record("r", 5, 8000)]);
    expect(found.map((r) => r?.id ?? null)).toEqual(["r", null]);
  });

  it("matches a purchase that posted days later, across a month change, but prefers the exact day", () => {
    const records = [record("nov", 30, 8000, { month: 10 }), record("dec", 5, 8000)];
    expect(findRecorded([coffee("2026-12-02")], records)[0]?.id).toBe("nov");
    expect(findRecorded([coffee("2026-12-03"), coffee("2026-12-05")], records).map((r) => r?.id)).toEqual(["nov", "dec"]);
    expect(findRecorded([coffee("2026-12-20")], records)[0]).toBeNull();
  });
});

describe("suggestItem", () => {
  const items = [item("n", "Netflix"), item("m", "Supermercado"), item("t", "Taxi")];

  it("uses item names and past comments, and stays silent when nothing resembles it", () => {
    const history = [record("1", 1, 1, { itemId: "m", comment: "Éxito calle 80" })];
    expect(suggestItem("NETFLIX.COM", items, [])).toBe("n");
    expect(suggestItem("COMPRA EXITO COLINA", items, history)).toBe("m");
    expect(suggestItem("COMPRA INTERNET", items, history)).toBeNull();
  });
});
