import type { NextConfig } from "next";
import withPWAInit from "next-pwa";

const withPWA = withPWAInit({
  dest: "public",
  register: true,
  skipWaiting: true,
  disable: process.env.NODE_ENV === "development",
});

const nextConfig: NextConfig = {
  reactCompiler: true,
  turbopack: {},
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "tesseract.js", "pdf-parse", "pdfjs-dist", "@napi-rs/canvas"],
  // Inlined into the client bundle at build time so the deployed version can be checked from
  // inside the app itself, without opening Vercel. VERCEL_GIT_COMMIT_SHA is set automatically by
  // Vercel's build system — no project configuration needed — and is empty outside Vercel.
  env: {
    NEXT_PUBLIC_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? "",
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
  // pdfjs-dist loads its worker script with a dynamic import, which Vercel's build-time file
  // tracing doesn't follow — the file exists in node_modules but never makes it into the
  // deployed function, so it 404s only in production, never in a local `next build`+`next start`
  // (where the full node_modules is still on disk).
  outputFileTracingIncludes: {
    "/api/mortgages/parse-statement": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
    // Two separate tesseract.js dependencies are each loaded via a dynamic, runtime-computed
    // `require()` (a path string built from a cachePath/feature-detection result, not a static
    // import) — build-time tracing only follows static imports, so without this both are silently
    // missing from the deployed function: the bundled OCR language file (src/lib/ocr-worker.ts),
    // and the WASM engine itself, whichever SIMD variant tesseract.js's own feature detection
    // picks at request time (we only ever use OEM.LSTM_ONLY, so only the "-lstm" cores apply).
    "/api/crypto/parse-receipt": ["./src/lib/tessdata/spa.traineddata", "./node_modules/tesseract.js-core/tesseract-core-*lstm*"],
    "/api/funds/parse-snapshot": ["./src/lib/tessdata/spa.traineddata", "./node_modules/tesseract.js-core/tesseract-core-*lstm*"],
    "/api/stocks/parse-price": ["./src/lib/tessdata/spa.traineddata", "./node_modules/tesseract.js-core/tesseract-core-*lstm*"],
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default withPWA(nextConfig as any);