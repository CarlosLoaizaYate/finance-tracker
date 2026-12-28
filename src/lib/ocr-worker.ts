import path from "path";
import { createWorker } from "tesseract.js";

// Without `cachePath`, tesseract.js downloads the Spanish language data fresh from a CDN
// (cdn.jsdelivr.net) on every cold start, since a serverless function's filesystem doesn't
// persist between invocations — slow, and occasionally hangs or fails outright depending on
// network conditions. Pointing it at a copy bundled directly into the deployment lets it find
// that file on disk immediately and skip the network entirely.
const TESSDATA_DIR = path.join(process.cwd(), "src/lib/tessdata");

export async function createOcrWorker() {
  // createWorker's internal load→loadLanguage→initialize chain swallows any rejection that
  // isn't specifically a `load` failure (a bare `.catch(() => {})` in its own source) — without
  // our own errorHandler here, a real failure in those later stages would otherwise hang this
  // call forever (up to Vercel's own 300s hard timeout) with no error ever surfacing anywhere.
  const workerPromise = createWorker("spa", 1, {
    cachePath: TESSDATA_DIR,
    errorHandler: err => console.error("[ocr-worker] job error:", err),
  });
  return Promise.race([
    workerPromise,
    new Promise<never>((_, reject) => setTimeout(
      () => reject(new Error("OCR worker init took over 25s (normally about 1s)")),
      25_000
    )),
  ]);
}
