import { describe, it, expect } from "vitest";
import { parseWeniaReceipt } from "./parse-wenia-receipt";

// Real OCR output (tesseract.js) from actual Wenia "Transacción exitosa" screenshots.
const SOL_PURCHASE_1 = `
05:49 E 7
"4 Wenia
Transacción exitosa $
Comprobante N* 632577
03/12/2026 5:44 AM
Recibiste
1,721948 SOL

Datos de la transacción

Comisión 0,002051 SOL
Monto de destino 1,724 SOL
Monto de origen 112,80132 USDW
Precio 65,43 USDW

Mostrar menos 7x
¿Quieres hacer algo más?
`;

const SOL_PURCHASE_2 = `
19:07 => E
< Gmail m7 ES
< Detalle del movimiento
Transacción exitosa $
Comprobante N* 642975
07/12/2026 7:06 PM
Recibiste
0,219738 SOL
Datos de la transacción
Comisión 0,000261 SOL
Monto de destino 0,22 SOL
Monto de origen 13,101 USDW
Precio 59,55 USDW
Mostrar menos 7x
¿Quieres hacer algo más?
`;

describe("parseWeniaReceipt", () => {
  it("parses a SOL purchase receipt", () => {
    const result = parseWeniaReceipt(SOL_PURCHASE_1);
    expect(result).toEqual({
      kind: "sol-purchase",
      date: "2026-12-03",
      receiptNumber: "632577",
      usdwAmount: 112.80132,
      commissionUsdw: 0,
      solPriceUsdw: 65.43,
      solAmount: 1.721948,
    });
  });

  it("parses a second SOL purchase receipt (detail view)", () => {
    const result = parseWeniaReceipt(SOL_PURCHASE_2);
    expect(result).toEqual({
      kind: "sol-purchase",
      date: "2026-12-07",
      receiptNumber: "642975",
      usdwAmount: 13.101,
      commissionUsdw: 0,
      solPriceUsdw: 59.55,
      solAmount: 0.219738,
    });
  });

  it("returns null for text that isn't a Wenia receipt", () => {
    expect(parseWeniaReceipt("some unrelated screenshot text")).toBeNull();
  });
});
