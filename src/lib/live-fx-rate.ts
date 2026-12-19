/** Free, keyless public API for the live USD/COP exchange rate — shared by the crypto snapshot's
 * "fetch live prices" button and the receipt importer (for valuing a direct USDW spend, which has
 * no price of its own on the receipt, at today's rate instead of a possibly stale stored one). */
const FX_URL = "https://api.exchangerate-api.com/v4/latest/USD";

export async function fetchLiveUsdCopRate(): Promise<number | null> {
  const res = await fetch(FX_URL);
  if (!res.ok) return null;
  const data = await res.json();
  const rate = data?.rates?.COP;
  return typeof rate === "number" ? rate : null;
}
