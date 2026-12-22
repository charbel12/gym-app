import fs from "node:fs";
import path from "node:path";
import {
  copyStandaloneAssets,
  root,
  standalone,
} from "./standalone-assets.mjs";

const bundleDir = path.join(root, "desktop-bundle");

copyStandaloneAssets();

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
