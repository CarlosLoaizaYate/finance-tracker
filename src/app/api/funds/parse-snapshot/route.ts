import { NextRequest, NextResponse } from "next/server";
import { createOcrWorker } from "@/lib/ocr-worker";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { parseFundSnapshot } from "@/lib/parse-fund-snapshot";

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
    const worker = await createOcrWorker();
    const { data: { text } } = await worker.recognize(buffer);
    await worker.terminate();

    const parsed = parseFundSnapshot(text);
    if (!parsed) {
      return NextResponse.json(
        { error: "No se reconoció el valor del fondo. Verifica que sea una captura de la pantalla \"Mi inversión\"." },
        { status: 422 }
      );
    }

    return NextResponse.json(parsed);
  } catch (error) {
    return apiError("funds/parse-snapshot", "parse snapshot", error);
  }
}
