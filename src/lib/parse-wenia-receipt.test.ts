import { describe, it, expect } from "vitest";
import { parseWeniaReceipt } from "./parse-wenia-receipt";

// Real OCR output from a USDW purchase whose peso amounts are tagged "COPW", not plain "COP".
const USDW_PURCHASE_COPW = `Transacción exitosa $
Comprobante N* 662451
24/12/2026 8:54 AM
Recibiste
293,7 USDW

Datos de la transacción

Comisión 0 USDW
Monto de destino 293,7 USDW
Monto de origen 999.046,98 COPW
Precio 3.401,59 COPW
`;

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

// Real OCR output from a "Compra Wenia Card" receipt (direct USDW spend, alphanumeric receipt
// number, no origin/price fields — a different shape from the exchange receipts above).
const CARD_PURCHASE = `18:31 1 — ES
< Detalle del movimiento
Transacción exitosa
Comprobante N*
ctx-3NF3EvggXaVYtAhWegCXxrEKBkT
09/12/2026 7:07 AM
Tipo de transacción:
Compra Wenia Card
Criptoactivos usados
6 20 USDW
Datos de la transacción
Monto vendido 20 USDW
Lo pagas a Wenia S.A.S por tu compra.
Comisión 0.00
N?* de tarjeta *7016
Mostrar menos 7
`;

// Real OCR output from a plain USDW-purchase receipt ("Compraste X USDW", no COP amount at all).
const USDW_BUY_NOCOP = `
Transacción exitosa
Comprobante N* 594542
14/12/2026 5:49 PM
Compraste
84,8101 USDW

Datos de la transacción
Comisión 0 COP
Monto total 84,8101 USDW
`;

describe("parseWeniaReceipt", () => {
  it("parses a plain USDW purchase receipt with no COP amount", () => {
    const result = parseWeniaReceipt(USDW_BUY_NOCOP);
    expect(result).toEqual({
      kind: "usdw-buy-nocop",
      date: "2026-12-14",
      receiptNumber: "594542",
      usdwAmount: 84.8101,
      commissionCop: 0,
    });
  });

  it("parses a Wenia Card purchase (direct USDW spend) receipt", () => {
    const result = parseWeniaReceipt(CARD_PURCHASE);
    expect(result).toEqual({
      kind: "usdw-spend",
      date: "2026-12-09",
      receiptNumber: "ctx-3NF3EvggXaVYtAhWegCXxrEKBkT",
      usdwAmount: 20,
      commissionUsdw: 0,
    });
  });

  it("parses a SOL purchase receipt, converting the SOL-denominated fee to its USDW value", () => {
    const result = parseWeniaReceipt(SOL_PURCHASE_1);
    expect(result).toMatchObject({
      kind: "sol-purchase",
      date: "2026-12-03",
      receiptNumber: "632577",
      usdwAmount: 112.80132,
      solPriceUsdw: 65.43,
      solAmount: 1.721948,
    });
    // 0.002051 SOL fee @ 65.43 USDW/SOL — Wenia charges this fee in SOL, never in USDW.
    expect((result as { commissionUsdw: number }).commissionUsdw).toBeCloseTo(0.13419693, 6);
  });

  it("parses a second SOL purchase receipt (detail view)", () => {
    const result = parseWeniaReceipt(SOL_PURCHASE_2);
    expect(result).toMatchObject({
      kind: "sol-purchase",
      date: "2026-12-07",
      receiptNumber: "642975",
      usdwAmount: 13.101,
      solPriceUsdw: 59.55,
      solAmount: 0.219738,
    });
    expect((result as { commissionUsdw: number }).commissionUsdw).toBeCloseTo(0.01554255, 6);
  });

  it("returns null for text that isn't a Wenia receipt", () => {
    expect(parseWeniaReceipt("some unrelated screenshot text")).toBeNull();
  });

  it("recognizes COPW as plain COP on a USDW purchase", () => {
    const result = parseWeniaReceipt(USDW_PURCHASE_COPW);
    expect(result).toEqual({
      kind: "usdw-purchase",
      date: "2026-12-24",
      receiptNumber: "662451",
      copAmount: 999046.98,
      commissionCop: 0,
      usdwAmount: 293.7,
    });
  });
});
