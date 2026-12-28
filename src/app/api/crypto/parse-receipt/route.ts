import { NextRequest, NextResponse } from "next/server";
import { createOcrWorker } from "@/lib/ocr-worker";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { parseWeniaReceipt } from "@/lib/parse-wenia-receipt";
import { fetchLiveUsdCopRate } from "@/lib/live-fx-rate";

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing file" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    console.error("[crypto/parse-receipt] file received, bytes:", buffer.length);
    const worker = await createOcrWorker();
    const t0 = Date.now();
    const { data: { text } } = await Promise.race([
      worker.recognize(buffer),
      new Promise<never>((_, reject) => setTimeout(
        () => reject(new Error("OCR recognize() stuck for 60s (past the point it took <1s locally)")),
        60_000
      )),
    ]);
    console.error("[crypto/parse-receipt] recognize done after", Date.now() - t0, "ms, text:", JSON.stringify(text));
    await worker.terminate();

    const parsed = parseWeniaReceipt(text);
    if (!parsed) {
      return NextResponse.json(
        { error: "No se reconoció el comprobante. Verifica que sea una captura de una \"Transacción exitosa\" de Wenia." },
        { status: 422 }
      );
    }

    // A direct USDW spend, or a "Compraste X USDW" purchase with no COP amount at all, has no
    // price of its own on the receipt — value it at today's rate (rather than whatever was last
    // saved in a snapshot) and hand it off as an ordinary usdw-sale/usdw-purchase.
    if (parsed.kind === "usdw-spend" || parsed.kind === "usdw-buy-nocop") {
      const liveRate = await fetchLiveUsdCopRate();
      if (liveRate == null) {
        return NextResponse.json(
          { error: "No se pudo obtener la tasa USD/COP en vivo para valorizar esta transacción. Intenta de nuevo en un momento." },
          { status: 502 }
        );
      }
      if (parsed.kind === "usdw-spend") {
        return NextResponse.json({
          kind: "usdw-sale",
          date: parsed.date,
          receiptNumber: parsed.receiptNumber,
          usdwAmount: parsed.usdwAmount,
          commissionCop: 0,
          copReceived: Math.round(parsed.usdwAmount * liveRate),
          estimated: true,
        });
      }
      return NextResponse.json({
        kind: "usdw-purchase",
        date: parsed.date,
        receiptNumber: parsed.receiptNumber,
        copAmount: Math.round(parsed.usdwAmount * liveRate) + parsed.commissionCop,
        commissionCop: parsed.commissionCop,
        usdwAmount: parsed.usdwAmount,
        estimated: true,
      });
    }

    return NextResponse.json(parsed);
  } catch (error) {
    return apiError("crypto/parse-receipt", "parse receipt", error);
  }
}
