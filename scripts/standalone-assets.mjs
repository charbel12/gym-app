import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const standalone = path.join(root, ".next", "standalone");

/** `output: "standalone"` leaves out static files; the server needs both. */
export function copyStandaloneAssets() {
  if (!fs.existsSync(path.join(standalone, "server.js"))) {
    console.error(
      "Missing .next/standalone/server.js — run `npm run build` first.",
    );
    process.exit(1);
  }

  const staticDest = path.join(standalone, ".next", "static");
  fs.mkdirSync(path.dirname(staticDest), { recursive: true });
  fs.cpSync(path.join(root, ".next", "static"), staticDest, { recursive: true });

  const publicSrc = path.join(root, "public");
  if (fs.existsSync(publicSrc)) {
    fs.cpSync(publicSrc, path.join(standalone, "public"), { recursive: true });
  }
}
