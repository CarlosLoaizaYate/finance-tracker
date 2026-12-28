import path from "path";
import fs from "fs";
import { createWorker } from "tesseract.js";

// Without `cachePath`, tesseract.js downloads the Spanish language data fresh from a CDN
// (cdn.jsdelivr.net) on every cold start, since a serverless function's filesystem doesn't
// persist between invocations — slow, and occasionally hangs or fails outright depending on
// network conditions. Pointing it at a copy bundled directly into the deployment lets it find
// that file on disk immediately and skip the network entirely.
const TESSDATA_DIR = path.join(process.cwd(), "src/lib/tessdata");

export async function createOcrWorker() {
  // Temporary diagnostics (see the "coptouswd.jpeg" investigation) — confirms whether the
  // bundled files are actually present on disk at the path this function expects, in the exact
  // environment (Vercel vs local) this code is running in, rather than assuming it from a build.
  const tessdataFile = path.join(TESSDATA_DIR, "spa.traineddata");
  console.error("[ocr-worker] cwd:", process.cwd(), "tessdataFile exists:", fs.existsSync(tessdataFile));
  const t0 = Date.now();
  // createWorker's internal load→loadLanguage→initialize chain swallows any rejection that
  // isn't specifically a `load` failure (a bare `.catch(() => {})` in its own source) — without
  // our own errorHandler here, a real failure in those later stages would otherwise hang this
  // call forever (up to Vercel's own 300s hard timeout) with no error ever surfacing anywhere.
  const workerPromise = createWorker("spa", 1, {
    cachePath: TESSDATA_DIR,
    logger: m => console.error("[ocr-worker]", Date.now() - t0, "ms:", m.status, m.progress),
    errorHandler: err => console.error("[ocr-worker] job error after", Date.now() - t0, "ms:", err),
  });
  const worker = await Promise.race([
    workerPromise,
    new Promise<never>((_, reject) => setTimeout(
      () => reject(new Error(`OCR worker init stuck for 25s (past the point it took <1s locally) — see [ocr-worker] logs for the last stage reached`)),
      25_000
    )),
  ]);
  console.error("[ocr-worker] worker ready after", Date.now() - t0, "ms");
  return worker;
}
