import Database from "better-sqlite3";
import { drizzle as drizzleSqlite } from "drizzle-orm/better-sqlite3";
import { drizzle as drizzleLibsql } from "drizzle-orm/libsql";
import fs from "node:fs";
import {
  migrateSqlite,
  MIGRATE_ALTERS,
  MIGRATE_BASE_ROWS,
  MIGRATE_CHARGE_LOG,
  MIGRATE_CHARGES,
  MIGRATE_COACH_LOG,
  MIGRATE_COACHES,
  MIGRATE_CODE_LOG,
  MIGRATE_CODES,
  MIGRATE_CREDITS,
  MIGRATE_INDEXES,
  MIGRATE_OPENING_STOCK,
  MIGRATE_SQL,
  MIGRATE_SYNC_LOG,
} from "./migrate";
import { getDataDir, getHostedMockDbPath } from "./paths";
import * as schema from "./schema";
import { HAS_OFFSET, TIMESTAMP_COLUMNS, toUtc } from "./timestamps";
import type { LocalDb } from "./local";

export type HostedKind = "turso" | "mock";

export function hasTursoSecrets() {
  return Boolean(
    process.env.TURSO_DATABASE_URL?.trim() &&
      process.env.TURSO_AUTH_TOKEN?.trim(),
  );
}

export function getHostedKind(): HostedKind {
  return hasTursoSecrets() ? "turso" : "mock";
}

type HostedHandle = {
  kind: HostedKind;
  // Query builders match the local SQLite driver closely enough for this slice.
  db: LocalDb;
};

function createMockHosted(): HostedHandle {
  const dataDir = getDataDir();
  if (!fs.existsSync(/*turbopackIgnore: true*/ dataDir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dataDir, { recursive: true });
  }
  const sqlite = new Database(getHostedMockDbPath());
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  migrateSqlite(sqlite, { server: true });
  sqlite.exec(MIGRATE_SYNC_LOG);
  sqlite.exec(MIGRATE_CHARGES);
  sqlite.exec(MIGRATE_CHARGE_LOG);
  sqlite.exec(MIGRATE_COACH_LOG);
  sqlite.transaction(() => {
    sqlite.exec(MIGRATE_CODE_LOG);
    sqlite.exec(MIGRATE_CODES);
  })();
  return { kind: "mock", db: drizzleSqlite(sqlite, { schema }) };
}

type LibsqlClient = {
  execute: (
    stmt: string | { sql: string; args?: unknown[] },
  ) => Promise<{ rows: Record<string, unknown>[] }>;
  executeMultiple?: (sql: string) => Promise<unknown>;
};

async function executeScript(client: LibsqlClient, script: string) {
  if (client.executeMultiple) {
    await client.executeMultiple(script);
    return;
  }
  for (const stmt of script
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)) {
    await client.execute(stmt);
  }
}

async function normaliseTimestamps(client: LibsqlClient) {
  let converted = 0;
  for (const [table, columns] of Object.entries(TIMESTAMP_COLUMNS)) {
    for (const column of columns) {
      const found = await client.execute({
        sql: `SELECT id, ${column} AS value FROM ${table} WHERE ${column} GLOB ?`,
        args: [HAS_OFFSET],
      });
      for (const row of found.rows) {
        await client.execute({
          sql: `UPDATE ${table} SET ${column} = ? WHERE id = ?`,
          args: [toUtc(row.value), row.id],
        });
        converted++;
      }
    }
  }
  if (converted) await client.execute("UPDATE sync_state SET pull_cursor = NULL");
}

async function migrateLibsql(client: LibsqlClient) {
  await executeScript(client, MIGRATE_SQL);

  for (const alter of MIGRATE_ALTERS) {
    const info = await client.execute(`PRAGMA table_info(${alter.table})`);
    const names = info.rows.map((r) => String(r.name ?? ""));
    if (!names.includes(alter.column)) {
      try {
        await client.execute(alter.ddl);
        if (alter.column === "credits_total") {
          await client.execute(MIGRATE_CREDITS);
        }
      } catch {
        // Column may already exist on a concurrent migrator.
      }
    }
  }

  await executeScript(client, MIGRATE_INDEXES);

  const now = new Date().toISOString();
  await client.execute({
    sql: `INSERT OR IGNORE INTO gyms (id, name, mode, created_at) VALUES (1, 'Spring Club', 'cloud', ?)`,
    args: [now],
  });
  await client.execute(MIGRATE_BASE_ROWS);
  await normaliseTimestamps(client);
  await client.execute(MIGRATE_OPENING_STOCK);
  await client.execute(MIGRATE_SYNC_LOG);
  await client.execute(MIGRATE_CHARGES);
  await client.execute(MIGRATE_CHARGE_LOG);
  await client.execute(MIGRATE_COACHES);
  await client.execute(MIGRATE_COACH_LOG);
  await client.execute(MIGRATE_CODE_LOG);
  await client.execute(MIGRATE_CODES);
  await client.execute(
    `INSERT INTO sync_state (gym_id, status, hosted_kind)
     SELECT 1, 'idle', 'turso'
     WHERE NOT EXISTS (SELECT 1 FROM sync_state WHERE gym_id = 1)`,
  );
}

async function createTursoHosted(): Promise<HostedHandle> {
  const { createClient } = await import("@libsql/client");
  const client = createClient({
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN!,
  });
  try {
    await migrateLibsql(client as unknown as LibsqlClient);
  } catch (error) {
    // Fall through to mock if Turso is unreachable so the app still boots.
    console.error("Turso migrate failed, using local hosted mock:", error);
    return createMockHosted();
  }
  return {
    kind: "turso",
    db: drizzleLibsql(client, { schema }) as unknown as LocalDb,
  };
}

const globalForHosted = globalThis as unknown as {
  springHosted?: HostedHandle | Promise<HostedHandle>;
};

export async function getHosted(): Promise<HostedHandle> {
  if (globalForHosted.springHosted) {
    return globalForHosted.springHosted;
  }
  const pending = hasTursoSecrets()
    ? createTursoHosted()
    : Promise.resolve(createMockHosted());
  globalForHosted.springHosted = pending;
  const handle = await pending;
  globalForHosted.springHosted = handle;
  return handle;
}

export async function getHostedDb() {
  return (await getHosted()).db;
}
