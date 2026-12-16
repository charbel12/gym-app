import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const standalone = path.join(root, ".next", "standalone");
const staticSrc = path.join(root, ".next", "static");
const staticDest = path.join(standalone, ".next", "static");
const publicSrc = path.join(root, "public");
const publicDest = path.join(standalone, "public");
const bundleDir = path.join(root, "desktop-bundle");

if (!fs.existsSync(path.join(standalone, "server.js"))) {
  console.error(
    "Missing .next/standalone/server.js — run `next build` with output: 'standalone' first.",
  );
  process.exit(1);
}

fs.mkdirSync(path.dirname(staticDest), { recursive: true });
fs.cpSync(staticSrc, staticDest, { recursive: true });

if (fs.existsSync(publicSrc)) {
  fs.cpSync(publicSrc, publicDest, { recursive: true });
}

// Do not ship whatever local SQLite happened to exist during build.
fs.rmSync(path.join(standalone, "data"), { recursive: true, force: true });

// Flatten into desktop-bundle with dereferenced symlinks.
fs.rmSync(bundleDir, { recursive: true, force: true });
fs.mkdirSync(bundleDir, { recursive: true });
fs.cpSync(standalone, bundleDir, { recursive: true, dereference: true });

// electron-builder drops folders named `node_modules` from extraResources when
 // they collide with the project. Rename so the native SQLite driver ships.
const nm = path.join(bundleDir, "node_modules");
const renamed = path.join(bundleDir, "nodejs_modules");
if (fs.existsSync(nm)) {
  fs.renameSync(nm, renamed);
}

const nestedNm = path.join(bundleDir, ".next", "node_modules");
if (fs.existsSync(nestedNm)) {
  fs.rmSync(nestedNm, { recursive: true, force: true });
}

if (!fs.existsSync(path.join(renamed, "better-sqlite3"))) {
  console.error("desktop-bundle is missing better-sqlite3 after rename.");
  process.exit(1);
}

console.log("Standalone app prepared for desktop packaging → desktop-bundle/");
