import path from "node:path";
import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";

// .env живёт в корне репозитория, а проект Next — в frontend/.
const repoRoot = path.basename(process.cwd()) === "frontend" ? path.resolve(process.cwd(), "..") : process.cwd();
loadEnvConfig(repoRoot);

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://mc.yandex.ru",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://mc.yandex.ru",
      "font-src 'self' data:",
      "connect-src 'self' ws: wss: https://mc.yandex.ru",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  reactStrictMode: true,
  images: { unoptimized: true },
  outputFileTracingRoot: repoRoot,
  experimental: { externalDir: true },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  async rewrites() {
    const backend = process.env.FASTAPI_URL || "http://127.0.0.1:8787";
    return {
      beforeFiles: [
        { source: "/ru/register", destination: "/register?lang=ru" },
        { source: "/ru/login", destination: "/login?lang=ru" },
        { source: "/ru/legal/:doc", destination: "/legal/:doc?lang=ru" },
        { source: "/api/:path*", destination: `${backend}/api/:path*` },
        { source: "/v1/:path*", destination: `${backend}/v1/:path*` },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
