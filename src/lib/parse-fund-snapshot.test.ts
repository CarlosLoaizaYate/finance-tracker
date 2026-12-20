import { describe, it, expect } from "vitest";
import { parseFundSnapshot } from "./parse-fund-snapshot";

// Real OCR output (tesseract.js) from an actual fund-app "Mi inversión" screenshot.
const ACCICUENTA = "20:57 2\nAccicuenta Mayor Riesgo\n$ 979.398,24\n+$ 114.409,17 (+13,22%)\nRentabilidad último año 10,62% E.A\nMi inversión Acerca de Movimientos\nMi balance diario O\nY 9973245\n18 ene 5 sept 24 abr 19 dic\nSemana Mes Año Total\nLs\n";

describe("parseFundSnapshot", () => {
  it("parses the fund name and current value from a real screenshot", () => {
    const result = parseFundSnapshot(ACCICUENTA);
    expect(result).toEqual({ fundName: "Accicuenta Mayor Riesgo", currentValue: 979398.24 });
  });

  it("returns null for text with no $-amount line", () => {
    expect(parseFundSnapshot("some unrelated screenshot text")).toBeNull();
  });

  it("returns null when the $-amount line is the very first line (no fund name above it)", () => {
    expect(parseFundSnapshot("$ 100,00\nsome other text")).toBeNull();
  });
});
