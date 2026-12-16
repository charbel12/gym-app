/**
 * Downloads a portable Node.js Windows x64 binary for the Electron installer.
 * Run on the machine that builds the Windows package (typically Windows).
 */
import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const NODE_VERSION = process.env.SPRING_CLUB_NODE_VERSION || "22.14.0";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "desktop-runtime", "win-x64");
const marker = path.join(outDir, "node.exe");
const zipName = `node-v${NODE_VERSION}-win-x64.zip`;
const url = `https://nodejs.org/dist/v${NODE_VERSION}/${zipName}`;

function download(fileUrl, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https
      .get(fileUrl, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          file.close();
          fs.unlinkSync(dest);
          download(res.headers.location, dest).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`Download failed: ${res.statusCode} ${fileUrl}`));
          return;
        }
        res.pipe(file);
        file.on("finish", () => file.close(() => resolve()));
      })
      .on("error", reject);
  });
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  if (fs.existsSync(marker)) {
    console.log(`Using existing ${marker}`);
    return;
  }

  const zipPath = path.join(outDir, zipName);
  console.log(`Downloading ${url}…`);
  await download(url, zipPath);

  // Prefer PowerShell Expand-Archive on Windows; unzip elsewhere.
  try {
    if (process.platform === "win32") {
      execFileSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-Command",
          `Expand-Archive -Path '${zipPath}' -DestinationPath '${outDir}' -Force`,
        ],
        { stdio: "inherit" },
      );
    } else {
      execFileSync("unzip", ["-o", zipPath, "-d", outDir], { stdio: "inherit" });
    }
  } catch (error) {
    console.error(
      "Failed to extract Node zip. On Linux/macOS install `unzip`; on Windows use PowerShell.",
    );
    throw error;
  }

  const extracted = path.join(outDir, `node-v${NODE_VERSION}-win-x64`);
  const exeSrc = path.join(extracted, "node.exe");
  if (!fs.existsSync(exeSrc)) {
    throw new Error(`Expected node.exe at ${exeSrc}`);
  }
  fs.copyFileSync(exeSrc, marker);
  fs.rmSync(extracted, { recursive: true, force: true });
  fs.unlinkSync(zipPath);
  console.log(`Ready: ${marker}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
