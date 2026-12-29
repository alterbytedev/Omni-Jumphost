import type { NextConfig } from "next";
import { SOURCE_MAPS_FILE } from "./src/lib/source-map-pack";

const isProduction = process.env.NODE_ENV === "production";

// The dev server blocks every address but localhost, so it is told the one of APP_URL.
const devHost = !isProduction && URL.canParse(process.env.APP_URL ?? "") ? new URL(process.env.APP_URL!).hostname : undefined;

/** What a page may load. Add the address of an outside service (analytics, maps) here. */
const contentSecurityPolicy = [
  "default-src 'self'",
  // React needs eval for its error screens while developing.
  `script-src 'self' 'unsafe-inline'${isProduction ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  // blob: is a picture that someone just chose and that is not uploaded yet.
  "img-src 'self' data: blob: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // Browsers ignore this one over plain http. Other subdomains are left alone on purpose.
  ...(isProduction
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
    : []),
];

const nextConfig: NextConfig = {
  // Only for a dev server next to yours: scripts/dev-service.sh and tests/e2e/setup-app.mts.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  ...(process.env.NEXT_DIST_DIR && { typescript: { tsconfigPath: "tsconfig.live.json" } }),
  ...(devHost && { allowedDevOrigins: [devHost] }),
  // Made and then packed by scripts/build-app.ts, for readable errors in the error log.
  productionBrowserSourceMaps: process.env.SOURCE_MAPS === "1",
  outputFileTracingIncludes: { "/**": [`./${SOURCE_MAPS_FILE}`] },
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
};

export default nextConfig;
