import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";

// Both are free, keyless, public APIs — no cost per call, just live market data.
const COINGECKO_URL = "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,solana&vs_currencies=usd";
const FX_URL = "https://api.exchangerate-api.com/v4/latest/USD";

export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const [coingeckoRes, fxRes] = await Promise.all([fetch(COINGECKO_URL), fetch(FX_URL)]);
    if (!coingeckoRes.ok || !fxRes.ok) {
      return NextResponse.json({ error: "No se pudo obtener los precios en vivo. Intenta de nuevo en un momento." }, { status: 502 });
    }

    const [prices, fx] = await Promise.all([coingeckoRes.json(), fxRes.json()]);
    const btcPriceUsd = prices?.bitcoin?.usd;
    const solPriceUsd = prices?.solana?.usd;
    const usdCopRate = fx?.rates?.COP;
    if (typeof btcPriceUsd !== "number" || typeof solPriceUsd !== "number" || typeof usdCopRate !== "number") {
      return NextResponse.json({ error: "Respuesta inesperada de la fuente de precios." }, { status: 502 });
    }

    return NextResponse.json({ btcPriceUsd, solPriceUsd, usdCopRate });
  } catch (error) {
    return apiError("crypto/live-rates", "GET", error);
  }
}
