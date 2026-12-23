import { NextRequest, NextResponse } from "next/server";
import { PDFParse } from "pdf-parse";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { parseDaviviendaStatement } from "@/lib/parse-davivienda-statement";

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
