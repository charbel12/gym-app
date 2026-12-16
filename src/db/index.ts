import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

const dataDir =
  process.env.SPRING_CLUB_DATA_DIR || path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "gym.sqlite");

function createDb() {
  if (!fs.existsSync(/*turbopackIgnore: true*/ dataDir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dataDir, { recursive: true });
  }

  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_name TEXT NOT NULL DEFAULT 'Spring Club',
      currency TEXT NOT NULL DEFAULT 'USD',
      usd_to_lbp_rate INTEGER NOT NULL DEFAULT 89500,
      coaches TEXT NOT NULL DEFAULT 'Ghassan Kharrat|Waddad Kharrat|Karl Kharrat',
      admin_password_hash TEXT
    );
  `);

  const settingsCols = sqlite
    .prepare("PRAGMA table_info(settings)")
    .all() as { name: string }[];
  if (!settingsCols.some((c) => c.name === "coaches")) {
    sqlite.exec(
      "ALTER TABLE settings ADD COLUMN coaches TEXT NOT NULL DEFAULT 'Ghassan Kharrat|Waddad Kharrat|Karl Kharrat'",
    );
  }
  if (!settingsCols.some((c) => c.name === "usd_to_lbp_rate")) {
    sqlite.exec(
      "ALTER TABLE settings ADD COLUMN usd_to_lbp_rate INTEGER NOT NULL DEFAULT 89500",
    );
  }

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      duration_days INTEGER NOT NULL,
      price_cents INTEGER NOT NULL,
      class_credits INTEGER,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL REFERENCES members(id),
      plan_id INTEGER NOT NULL REFERENCES plans(id),
      status TEXT NOT NULL DEFAULT 'active',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      frozen_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL REFERENCES members(id),
      subscription_id INTEGER REFERENCES subscriptions(id),
      amount_cents INTEGER NOT NULL,
      method TEXT NOT NULL DEFAULT 'cash',
      note TEXT,
      paid_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sku TEXT NOT NULL,
      price_cents INTEGER NOT NULL,
      quantity_on_hand INTEGER NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stock_moves (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id),
      delta INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      total_cents INTEGER NOT NULL,
      method TEXT NOT NULL DEFAULT 'cash',
      note TEXT,
      sold_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL REFERENCES sales(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      quantity INTEGER NOT NULL,
      unit_price_cents INTEGER NOT NULL,
      line_total_cents INTEGER NOT NULL
    );
  `);

  return drizzle(sqlite, { schema });
}

const globalForDb = globalThis as unknown as {
  forgeDb?: ReturnType<typeof createDb>;
};

export const db = globalForDb.forgeDb ?? createDb();

if (process.env.NODE_ENV !== "production") {
  globalForDb.forgeDb = db;
}
