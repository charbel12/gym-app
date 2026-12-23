import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { migrateSqlite, SCHEMA_VERSION } from "./migrate";

/*
 * Files in the data folder while restoring:
 *   pending-restore.sqlite  chosen by the owner, swapped in at the next start
 *   gym.before-restore.sqlite  the database it replaces, until the new one opens
 */
export const PENDING_FILE = "pending-restore.sqlite";
const PREVIOUS_FILE = "gym.before-restore.sqlite";

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

/** Tables every version of the app has had. */
const REQUIRED = [
  "gyms",
  "users",
  "settings",
  "members",
  "plans",
  "subscriptions",
  "payments",
  "products",
  "stock_moves",
  "sales",
  "sale_items",
];

export type BackupSummary = {
  members: number;
  payments: number;
  sales: number;
  latest: string | null;
};

export function summarise(sqlite: Database.Database): BackupSummary {
  const count = (table: string) =>
    (sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number })
      .n;
  const { at } = sqlite
    .prepare(
      `SELECT max(at) AS at FROM (
         SELECT created_at AS at FROM members
         UNION ALL SELECT paid_at FROM payments
         UNION ALL SELECT sold_at FROM sales)`,
    )
    .get() as { at: string | null };
  return {
    members: count("members"),
    payments: count("payments"),
    sales: count("sales"),
    latest: at,
  };
}

/** Throws with a message for the owner unless this is a sound gym database. */
export function inspectDatabase(file: string): BackupSummary {
  let sqlite: Database.Database | undefined;
  try {
    sqlite = new Database(file, { readonly: true, fileMustExist: true });
    if (sqlite.pragma("integrity_check", { simple: true }) !== "ok") {
      throw new Error("The file is damaged");
    }
    const tables = new Set(
      (
        sqlite
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all() as { name: string }[]
      ).map((row) => row.name),
    );
    if (!REQUIRED.every((name) => tables.has(name))) {
      throw new Error("This is not a Spring Club backup");
    }
    if (Number(sqlite.pragma("user_version", { simple: true })) > SCHEMA_VERSION) {
      throw new Error("This backup is from a newer version of the app");
    }
    return summarise(sqlite);
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code.startsWith("SQLITE")) {
      throw new Error("The file is damaged or not a database");
    }
    throw error;
  } finally {
    sqlite?.close();
  }
}

/** A consistent copy, including what is still in the write-ahead log. */
export function snapshot(sqlite: Database.Database, target: string) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  // Under its own name first, so two processes cannot delete each other's copy.
  const partial = `${target}.${process.pid}.tmp`;
  fs.rmSync(partial, { force: true });
  sqlite.prepare("VACUUM INTO ?").run(partial);
  fs.renameSync(partial, target);
}

export function backupBeforeMigration(
  sqlite: Database.Database,
  dataDir: string,
) {
  const version = Number(sqlite.pragma("user_version", { simple: true }));
  const hasData = sqlite
    .prepare("SELECT 1 FROM sqlite_master WHERE name = 'members'")
    .get();
  if (!hasData || version >= SCHEMA_VERSION) return;
  snapshot(
    sqlite,
    path.join(dataDir, "backups", `gym-premigrate-${stamp()}.sqlite`),
  );
}

function removeSidecars(file: string) {
  fs.rmSync(`${file}-wal`, { force: true });
  fs.rmSync(`${file}-shm`, { force: true });
}

/** Migrate the restored file, and end every session that was open before. */
function prepare(file: string) {
  const sqlite = new Database(file, { fileMustExist: true });
  try {
    sqlite.pragma("journal_mode = WAL");
    migrateSqlite(sqlite);
    // Restoring is for a desk on its own: nothing is left waiting to sync.
    sqlite.exec("DELETE FROM sync_outbox; UPDATE settings SET mode = 'local'");
    const version = Math.floor(Date.now() / 1000);
    sqlite.prepare("UPDATE settings SET session_version = ?").run(version);
    sqlite.prepare("UPDATE users SET session_version = ?").run(version);
  } finally {
    sqlite.close();
  }
}

/**
 * Swap in a chosen backup. Safe to interrupt at any step: the next start either
 * finishes the job or puts the previous database back.
 */
export function applyPendingRestore(dataDir: string) {
  const live = path.join(dataDir, "gym.sqlite");
  const pending = path.join(dataDir, PENDING_FILE);
  const previous = path.join(dataDir, PREVIOUS_FILE);

  if (fs.existsSync(pending)) {
    if (!fs.existsSync(previous) && fs.existsSync(live)) {
      const sqlite = new Database(live);
      sqlite.pragma("wal_checkpoint(TRUNCATE)");
      sqlite.close();
      removeSidecars(live);
      fs.renameSync(live, previous);
    }
    removeSidecars(live);
    fs.renameSync(pending, live);
  }
  if (!fs.existsSync(previous)) return;

  try {
    if (!fs.existsSync(live)) throw new Error("Restore was not finished");
    inspectDatabase(live);
    prepare(live);
    // Keep what was replaced, in case something was entered after confirming.
    const backups = path.join(dataDir, "backups");
    fs.mkdirSync(backups, { recursive: true });
    fs.renameSync(
      previous,
      path.join(backups, `gym-replaced-${stamp()}.sqlite`),
    );
  } catch (error) {
    console.error("Restore failed, keeping the previous data:", error);
    removeSidecars(live);
    fs.rmSync(live, { force: true });
    fs.renameSync(previous, live);
  }
}
