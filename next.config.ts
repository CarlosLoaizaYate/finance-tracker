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
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default withPWA(nextConfig as any);