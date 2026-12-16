import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Spring Club is a request-dynamic SQLite admin console (auth, Date, mutations).
  // Cache Components / Instant Navigations are a poor fit and surface DB insights.
  cacheComponents: false,
  serverExternalPackages: ["better-sqlite3"],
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
