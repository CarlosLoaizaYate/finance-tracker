import { describe, it, expect } from "vitest";
import { parseStockPrice } from "./parse-stock-price";

// Real OCR output (tesseract.js) from an actual Trii stock-detail screenshot. The ticker/logo
// text ("!8IT, - ¡iShares Bitcoin Trust") is garbled by OCR — this parser doesn't rely on it.
const IBIT_SCREEN = "20:58 ul = E\nshares WT: NL)\n!8IT, - ¡iShares Bitcoin Trust\n$ 88.380,0\n$0 (+00%)\nIm sm 15m 1h D -|44 44 - 7\nEn 130000.00\n+ Trii\nAgpto.a —1620.00 (-1.80%) 120000.00\n110000.00\n100000.00\n, 88380.00\n80000.00\nDic 14 23\nMi inversión\n$ 1.148.940,0\n-$ 390.060,00 (-25.345%)\nAcciones Costo promedio por acción\n13 $118.384,61\nTe\napertura de bolsa.\n";

describe("parseStockPrice", () => {
  it("extracts the per-share price (first $-amount), ignoring the position total further down", () => {
    expect(parseStockPrice(IBIT_SCREEN)).toEqual({ pricePerShare: 88380 });
  });

  it("returns null for text that isn't this screen", () => {
    expect(parseStockPrice("some unrelated screenshot text")).toBeNull();
  });
});
