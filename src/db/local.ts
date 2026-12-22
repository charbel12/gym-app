import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import { migrateSqlite } from "./migrate";
import { getDataDir, getLocalDbPath } from "./paths";
import { applyPendingRestore, backupBeforeMigration } from "./restore";
import * as schema from "./schema";

function createLocalDb() {
  const dataDir = getDataDir();
  if (!fs.existsSync(/*turbopackIgnore: true*/ dataDir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dataDir, { recursive: true });
  }

  // Before anything has the database open.
  applyPendingRestore(dataDir);

  const sqlite = new Database(getLocalDbPath());
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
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
