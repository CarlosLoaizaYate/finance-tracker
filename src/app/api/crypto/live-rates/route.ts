import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { fetchLiveUsdCopRate } from "@/lib/live-fx-rate";

// Free, keyless, public API — no cost per call, just live market data.
const COINGECKO_URL = "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,solana&vs_currencies=usd";

export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const [coingeckoRes, usdCopRate] = await Promise.all([fetch(COINGECKO_URL), fetchLiveUsdCopRate()]);
    if (!coingeckoRes.ok || usdCopRate == null) {
      return NextResponse.json({ error: "No se pudo obtener los precios en vivo. Intenta de nuevo en un momento." }, { status: 502 });
    }

    const prices = await coingeckoRes.json();
    const btcPriceUsd = prices?.bitcoin?.usd;
    const solPriceUsd = prices?.solana?.usd;
    if (typeof btcPriceUsd !== "number" || typeof solPriceUsd !== "number") {
      return NextResponse.json({ error: "Respuesta inesperada de la fuente de precios." }, { status: 502 });
    }

    return NextResponse.json({ btcPriceUsd, solPriceUsd, usdCopRate });
  } catch (error) {
    return apiError("crypto/live-rates", "GET", error);
  }
}
