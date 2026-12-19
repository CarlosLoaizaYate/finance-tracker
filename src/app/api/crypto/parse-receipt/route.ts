import { NextRequest, NextResponse } from "next/server";
import { createWorker } from "tesseract.js";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { parseWeniaReceipt } from "@/lib/parse-wenia-receipt";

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
    const worker = await createWorker("spa");
    const { data: { text } } = await worker.recognize(buffer);
    await worker.terminate();

    const parsed = parseWeniaReceipt(text);
    if (!parsed) {
      return NextResponse.json(
        { error: "No se reconoció el comprobante. Verifica que sea una captura de una \"Transacción exitosa\" de Wenia." },
        { status: 422 }
      );
    }

    return NextResponse.json(parsed);
  } catch (error) {
    return apiError("crypto/parse-receipt", "parse receipt", error);
  }
}
