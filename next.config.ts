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
    // tesseract.js on Node runs its OCR in a worker_threads.Worker pointed at a file path string
    // (src/worker/node/spawnWorker.js) — tracing picks up that one entry file (because it can see
    // the literal path), but never recursively follows ITS OWN requires (e.g. worker-script/node/
    // index.js's `require('..')` for worker-script/index.js), since those aren't reached via a
    // normal static import graph at all. Confirmed in production: "Cannot find module '..'"
    // thrown from exactly that file, after a legitimate file upload got stuck for minutes with no
    // response — the thrown error was never surfaced to the client as a real error, just a bare
    // dropped connection. Safest fix is to include the whole (small, ~2MB) package tree rather
    // than keep whack-a-moling individual files one production failure at a time.
    // Same applies to tesseract.js-core: its only reference is a `require()` built at runtime from
    // wasm-feature-detect's result, so static tracing can't resolve it either — we only ever use
    // OEM.LSTM_ONLY, so only the "-lstm" cores are needed, whichever SIMD variant gets picked.
    // And the bundled OCR language file (src/lib/ocr-worker.ts) is only ever referenced by a path
    // string built at runtime too.
    "/api/crypto/parse-receipt": ["./node_modules/tesseract.js/**/*", "./node_modules/tesseract.js-core/tesseract-core-*lstm*", "./src/lib/tessdata/spa.traineddata"],
    "/api/funds/parse-snapshot": ["./node_modules/tesseract.js/**/*", "./node_modules/tesseract.js-core/tesseract-core-*lstm*", "./src/lib/tessdata/spa.traineddata"],
    "/api/stocks/parse-price": ["./node_modules/tesseract.js/**/*", "./node_modules/tesseract.js-core/tesseract-core-*lstm*", "./src/lib/tessdata/spa.traineddata"],
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default withPWA(nextConfig as any);