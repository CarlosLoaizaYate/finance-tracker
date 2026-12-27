import path from "path";
import { createWorker } from "tesseract.js";

// Without `cachePath`, tesseract.js downloads the Spanish language data fresh from a CDN
// (cdn.jsdelivr.net) on every cold start, since a serverless function's filesystem doesn't
// persist between invocations — slow, and occasionally hangs or fails outright depending on
// network conditions. Pointing it at a copy bundled directly into the deployment lets it find
// that file on disk immediately and skip the network entirely.
const TESSDATA_DIR = path.join(process.cwd(), "src/lib/tessdata");

export async function createOcrWorker() {
  return createWorker("spa", 1, { cachePath: TESSDATA_DIR });
}
