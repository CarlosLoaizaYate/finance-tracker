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
    // The bundled OCR language file (src/lib/ocr-worker.ts) is only ever referenced by a path
    // string built at runtime, so build-time tracing won't pick it up on its own either.
    "/api/crypto/parse-receipt": ["./src/lib/tessdata/spa.traineddata"],
    "/api/funds/parse-snapshot": ["./src/lib/tessdata/spa.traineddata"],
    "/api/stocks/parse-price": ["./src/lib/tessdata/spa.traineddata"],
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default withPWA(nextConfig as any);