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
// Next copies .env files into the standalone output. They must not ship either.
for (const name of [".env", ".env.production"]) {
  fs.rmSync(path.join(standalone, name), { force: true });
}

// Flatten into desktop-bundle with dereferenced symlinks.
fs.rmSync(bundleDir, { recursive: true, force: true });
fs.mkdirSync(bundleDir, { recursive: true });
fs.cpSync(standalone, bundleDir, { recursive: true, dereference: true });

// cpSync leaves nested links in place even with `dereference`. Next's aliases in
// .next/node_modules are links to this machine, so replace each with a real copy.
for (const entry of fs.readdirSync(bundleDir, { recursive: true, withFileTypes: true })) {
  if (!entry.isSymbolicLink()) continue;
  const link = path.join(entry.parentPath, entry.name);
  const target = fs.realpathSync(link);
  fs.rmSync(link, { recursive: true, force: true });
  fs.cpSync(target, link, { recursive: true, dereference: true });
}

// The server needs both node_modules folders under these names. Next loads some
// packages with `import()` through hashed aliases in .next/node_modules, and
// `import()` ignores NODE_PATH. scripts/after-pack.cjs copies the bundle into the
// app, because electron-builder's extraResources drops node_modules folders.
const nm = path.join(bundleDir, "node_modules");
if (!fs.existsSync(path.join(nm, "better-sqlite3"))) {
  console.error("desktop-bundle is missing better-sqlite3.");
  process.exit(1);
}

// The libsql addon needs the Visual C++ runtime, which a fresh Windows PC lacks.
if (process.platform === "win32") {
  const libsql = path.join(nm, "@libsql", "win32-x64-msvc");
  const dll = path.join(process.env.SystemRoot, "System32", "vcruntime140.dll");
  if (!fs.existsSync(libsql) || !fs.existsSync(dll)) {
    console.error(`Cannot bundle the Visual C++ runtime: need ${libsql} and ${dll}.`);
    process.exit(1);
  }
  fs.copyFileSync(dll, path.join(libsql, "vcruntime140.dll"));
}

console.log("Standalone app prepared for desktop packaging → desktop-bundle/");
