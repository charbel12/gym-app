import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Spring Club is a request-dynamic SQLite admin console (auth, Date, mutations).
  // Cache Components / Instant Navigations are a poor fit and surface DB insights.
  cacheComponents: false,
  // Required for the Windows Electron installer (local Node server + native SQLite).
  output: "standalone",
  // Tracing otherwise sweeps build output and local data into the server bundle.
  outputFileTracingExcludes: {
    "/*": ["./data/**/*", "./desktop-*/**/*", "./dist-desktop/**/*"],
    "next-server": ["./data/**/*", "./desktop-*/**/*", "./dist-desktop/**/*"],
  },
  serverExternalPackages: ["better-sqlite3", "@libsql/client", "libsql"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
