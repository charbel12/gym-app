import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import { migrateSqlite } from "./migrate";
import { getDataDir, getLocalDbPath } from "./paths";
import { applyPendingRestore, backupBeforeMigration } from "./restore";
import * as schema from "./schema";

/**
 * On a new database, SQLite can answer "locked" to this at once, ignoring the
 * timeout, while another process is doing the same. So try again shortly.
 */
function enableWal(sqlite: Database.Database) {
  for (let attempt = 1; ; attempt++) {
    try {
      sqlite.pragma("journal_mode = WAL");
      return;
    } catch (error) {
      const code = (error as { code?: string }).code ?? "";
      if (!code.startsWith("SQLITE_BUSY") || attempt === 100) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

function createLocalDb() {
  const dataDir = getDataDir();
  if (!fs.existsSync(/*turbopackIgnore: true*/ dataDir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dataDir, { recursive: true });
  }

  // Before anything has the database open.
  applyPendingRestore(dataDir);

  // Long enough to sit out another process upgrading a large database.
  const sqlite = new Database(getLocalDbPath(), { timeout: 30_000 });
  enableWal(sqlite);
  sqlite.pragma("foreign_keys = ON");
  // A sale or payment must survive a power cut the moment it is confirmed.
  sqlite.pragma("synchronous = FULL");
  // The 2 MB default is small once years of history have built up.
  sqlite.pragma("cache_size = -64000");
  backupBeforeMigration(sqlite, dataDir);
  migrateSqlite(sqlite);
  return drizzle(sqlite, { schema });
}

const globalForDb = globalThis as unknown as {
  springLocalDb?: ReturnType<typeof createLocalDb>;
};

export function getLocalDb() {
  if (!globalForDb.springLocalDb) {
    globalForDb.springLocalDb = createLocalDb();
  }
  return globalForDb.springLocalDb;
}

export type LocalDb = ReturnType<typeof createLocalDb>;
