import { NextRequest, NextResponse } from "next/server";
import { PDFParse } from "pdf-parse";
import { DOMMatrix, ImageData, Path2D } from "@napi-rs/canvas";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { parseDaviviendaStatement } from "@/lib/parse-davivienda-statement";

// pdf-parse normally gets these from a worker thread that sets them up internally, but that
// worker fails to spin up in Vercel's serverless runtime, and pdfjs-dist falls back to running
// inline on the main thread — where these were never polyfilled, so text extraction throws
// "DOMMatrix is not defined" before it ever reaches our own parsing logic.
if (typeof globalThis.DOMMatrix === "undefined") {
  Object.assign(globalThis, { DOMMatrix, ImageData, Path2D });
}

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
    // Davivienda's mortgage statements are password-protected (the account holder's cédula) —
    // without it, pdf-parse throws before parseDaviviendaStatement ever gets a chance to run.
    const parser = new PDFParse({ data: buffer, password: process.env.DAVIVIENDA_PDF_PASSWORD });
    const { text } = await parser.getText();

    const parsed = parseDaviviendaStatement(text);
    if (!parsed) {
      return NextResponse.json(
        { error: "No se reconoció el formato del extracto. Verifica que sea un \"Extracto Crédito Hipotecario\" de Davivienda." },
        { status: 422 }
      );
    }

    return NextResponse.json(parsed);
  } catch (error) {
    return apiError("mortgages/parse-statement", "parse statement", error);
  }
}
