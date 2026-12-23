import { describe, it, expect } from "vitest";
import { parseDaviviendaStatement } from "./parse-davivienda-statement";

// Reconstructed from a real Davivienda "Extracto Crédito Hipotecario" PDF's extracted text,
// in roughly the order pdf-parse would read it (reading order, not visual columns).
const SAMPLE_STATEMENT_TEXT = `
Extracto Crédito Hipotecario
570046210016790-1
Apreciado Cliente Páguese antes del Dic. 15/2026
CARLOS ALFREDO LOAIZA YATE + Valor Prorrogado $0.00
+ Valor Cuota Mes $908,000.00
Periodo Liquidado Nov. 15/2026 - Dic. 15/2026

Total Abonado: $4,270,171.72
Valores en Pesos
Seguro de Vida $11,636.00
Seguro de Incendio y Anexos $45,335.00
Seguro Protección de Pagos $0.00
Otros Cargos * $0.00
Intereses de Mora $0.00
Intereses Corrientes $338,866.89
Abonos a Capital $3,710,576.11
Total Aplicado $4,270,171.72
Valor Pagado Por Anticipado $0.00

Nuevo Saldo de su crédito
Saldo Anterior: Oct. 15/2026 $ 54,856,739.66
- Total Aplicado en el Periodo $ 4,270,171.72
+ Intereses Corrientes $ 502,624.61
+ Intereses de Mora $ 0.00
+ Seguros $ 56,971.00
+ Valores Prorrogados $ 0.00
+ Otros Cargos * $ 0.00
Saldo a: Nov. 15/2026 $ 51,234,558.43

Fecha Valor en pesos No. Operación Clase de Movimiento
16Oct2026 $776,414.00 00816179 TRANSFERENCIA Z
16Oct2026 $1,230,000.00 02155432 ABONO EXTRAORDI
15Nov2026 $163,757.72 00000001 NC COBERTURA TA
15Nov2026 $2,100,000.00 05505845 ABONO EXTRAORDI
`;

describe("parseDaviviendaStatement", () => {
  it("extracts all fields from a real monthly statement", () => {
    const result = parseDaviviendaStatement(SAMPLE_STATEMENT_TEXT);
    expect(result).not.toBeNull();
    expect(result!.principalPaid).toBeCloseTo(3710576.11, 2);
    expect(result!.interestPaid).toBeCloseTo(338866.89, 2);
    expect(result!.interestCovered).toBeCloseTo(163757.72, 2);
    expect(result!.insurancePaid).toBeCloseTo(56971.00, 2);
    expect(result!.previousBalance).toBeCloseTo(54856739.66, 2);
    expect(result!.previousBalanceDate).toBe("2026-10-15");
    expect(result!.realBalance).toBeCloseTo(51234558.43, 2);
    expect(result!.realBalanceDate).toBe("2026-11-15");
    // The regular cuota's own TRANSFERENCIA posted 16Oct2026 — well before the period's own
    // Nov. 15 cutoff, not on or near it.
    expect(result!.paymentDate).toBe("2026-10-16");
  });

  it("returns null for text that isn't this statement type", () => {
    expect(parseDaviviendaStatement("some unrelated PDF text")).toBeNull();
  });

  it("falls back to a null paymentDate when the movements table has no TRANSFERENCIA row yet", () => {
    const noMovements = SAMPLE_STATEMENT_TEXT.replace(/16Oct2026 \$776,414\.00 00816179 TRANSFERENCIA Z\n/, "");
    const result = parseDaviviendaStatement(noMovements);
    expect(result).not.toBeNull();
    expect(result!.paymentDate).toBeNull();
  });
});
