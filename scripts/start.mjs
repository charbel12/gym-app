/**
 * `npm start`: run the standalone production server against the same data
 * folder as `npm run dev`. Environment variables override every default.
 */
import path from "node:path";
import { spawn } from "node:child_process";
import nextEnv from "@next/env";
import { copyStandaloneAssets, root, standalone } from "./standalone-assets.mjs";

// server.js changes into .next/standalone, so read .env files and resolve the
// data folder from the project before starting it.
nextEnv.loadEnvConfig(root);
copyStandaloneAssets();

const server = spawn(process.execPath, [path.join(standalone, "server.js")], {
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_ENV: "production",
    HOSTNAME: process.env.SPRING_CLUB_HOST || "127.0.0.1",
    PORT: process.env.SPRING_CLUB_PORT || process.env.PORT || "43127",
    SPRING_CLUB_DATA_DIR: path.resolve(
      root,
      process.env.SPRING_CLUB_DATA_DIR || "data",
    ),
  },
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.kill(signal));
}
server.on("exit", (code) => process.exit(code ?? 0));
