import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { getLocalDb } from "@/db";
import { getBackupDir, getDataDir } from "@/db/paths";
import { inspectDatabase, PENDING_FILE, summarise } from "@/db/restore";

const DAILY = /^gym-(\d{4}-\d{2}-\d{2})\.sqlite$/;
export const BACKUP_NAME = /^gym-[A-Za-z0-9-]+\.sqlite$/;
const UPLOAD_FILE = "restore-upload.tmp";
/** Years of history pass 500 MB; one write takes at most 2 GB. */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024 - 1;

const sqlite = () => getLocalDb().$client;

// ---- the second folder is this PC's own choice, so it is not synced

const optionsFile = () => path.join(getDataDir(), "backup-options.json");

export function readBackupOptions(): {
  secondFolder: string;
  copyError: string | null;
} {
  try {
    return {
      secondFolder: "",
      copyError: null,
      ...JSON.parse(fs.readFileSync(optionsFile(), "utf8")),
    };
  } catch {
    return { secondFolder: "", copyError: null };
  }
}

function writeOptions(options: ReturnType<typeof readBackupOptions>) {
  fs.writeFileSync(optionsFile(), JSON.stringify(options));
}

export function setSecondFolder(folder: string) {
  if (folder) {
    if (!path.isAbsolute(folder)) return "Enter the full path of the folder";
    try {
      if (!fs.statSync(folder).isDirectory()) return "That is not a folder";
      fs.accessSync(folder, fs.constants.W_OK);
    } catch {
      return "That folder cannot be written to";
    }
  }
  writeOptions({ secondFolder: folder, copyError: null });
  return null;
}

/** Without holding up the desk: a USB drive can take many seconds. */
async function copyToSecondFolder(file: string) {
  const options = readBackupOptions();
  if (!options.secondFolder) return;
  const target = path.join(options.secondFolder, path.basename(file));
  try {
    await fs.promises.copyFile(file, `${target}.part`);
    fs.renameSync(`${target}.part`, target);
    // The same rule as the first folder, or the drive fills up and copies stop.
    prune(options.secondFolder);
    writeOptions({ ...options, copyError: null });
  } catch (error) {
    writeOptions({
      ...options,
      copyError: error instanceof Error ? error.message : "Copy failed",
    });
  }
}

// ---- making and listing

/** Written under a temporary name and renamed once it has been checked. */
export async function createBackup(name: string) {
  const dir = getBackupDir();
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, name);
  const temporary = `${target}.part`;
  try {
    await sqlite().backup(temporary);
    const copy = new Database(temporary);
    try {
      // The full check takes many seconds on a large file and stops the app.
      if (copy.pragma("quick_check", { simple: true }) !== "ok") {
        throw new Error("The backup failed its check");
      }
    } finally {
      copy.close();
    }
    fs.renameSync(temporary, target);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  await copyToSecondFolder(target);
  return target;
}

export function listBackups(dir = getBackupDir()) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => BACKUP_NAME.test(name))
    .map((name) => {
      const stat = fs.statSync(path.join(dir, name));
      return { name, bytes: stat.size, at: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

export function backupPath(name: string) {
  if (!BACKUP_NAME.test(name)) return null;
  const file = path.join(getBackupDir(), name);
  return fs.existsSync(file) ? file : null;
}

/** The newest 14 days, and the last one of each of the newest 6 months. */
export function dailiesToKeep(names: string[]) {
  const days = names.filter((n) => DAILY.test(n)).sort().reverse();
  const months = new Map<string, string>();
  for (const name of days) {
    const month = DAILY.exec(name)![1].slice(0, 7);
    if (!months.has(month)) months.set(month, name);
  }
  return new Set([...days.slice(0, 14), ...[...months.values()].slice(0, 6)]);
}

/** Removes only files this app names; anything else in the folder stays. */
function prune(dir = getBackupDir()) {
  const names = listBackups(dir).map((b) => b.name);
  const keep = dailiesToKeep(names);
  const others = (prefix: string) =>
    names.filter((n) => n.startsWith(prefix)).slice(5);
  for (const name of [
    ...names.filter((n) => DAILY.test(n) && !keep.has(n)),
    ...others("gym-safety-"),
    ...others("gym-premigrate-"),
    ...others("gym-replaced-"),
    ...others("gym-manual-"),
  ]) {
    fs.rmSync(path.join(dir, name), { force: true });
  }
}

let running: Promise<unknown> | null = null;

/** Once a day, on the first page opened. */
export async function dailyBackup(today: string) {
  const name = `gym-${today}.sqlite`;
  if (running || fs.existsSync(path.join(getBackupDir(), name))) return;
  running = createBackup(name).then(() => prune());
  try {
    await running;
  } finally {
    running = null;
  }
}

export async function backupNow() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  await createBackup(`gym-manual-${stamp}.sqlite`);
  prune();
}

/** Days since the last backup, or null when there has never been one. */
export function daysSinceBackup(now = Date.now()) {
  const newest = listBackups().find(
    (b) => !b.name.startsWith("gym-replaced-"),
  );
  return newest
    ? Math.floor((now - Date.parse(newest.at)) / 86_400_000)
    : null;
}

// ---- restore

const uploadPath = () => path.join(getDataDir(), UPLOAD_FILE);

/** Reading a database in WAL mode leaves two small files beside it. */
function removeSidecars() {
  for (const suffix of ["-wal", "-shm"]) {
    fs.rmSync(`${uploadPath()}${suffix}`, { force: true });
  }
}

/** Check an uploaded file and hold it until the owner types RESTORE. */
export function stageRestore(bytes: Buffer) {
  const file = uploadPath();
  fs.writeFileSync(file, bytes);
  try {
    return { backup: inspectDatabase(file), current: summarise(sqlite()) };
  } catch (error) {
    fs.rmSync(file, { force: true });
    throw error;
  } finally {
    removeSidecars();
  }
}

export async function confirmRestore() {
  if (!fs.existsSync(uploadPath())) throw new Error("Choose the file again");
  inspectDatabase(uploadPath());
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  await createBackup(`gym-safety-${stamp}.sqlite`);
  removeSidecars();
  fs.renameSync(uploadPath(), path.join(getDataDir(), PENDING_FILE));
}

export function restorePending() {
  return fs.existsSync(path.join(getDataDir(), PENDING_FILE));
}
