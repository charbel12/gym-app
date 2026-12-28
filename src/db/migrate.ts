import type Database from "better-sqlite3";
import { HAS_OFFSET, TIMESTAMP_COLUMNS, toUtc } from "./timestamps";

import {
  DEFAULT_COUNTRY_CODE,
  DEFAULT_REMINDER_TEMPLATE,
} from "../lib/reminder";
import { CODE_ALPHABET, CODE_LENGTH } from "../lib/check-in-code";

/**
 * Stored in the database. Raise it with every new table, column or data
 * migration: it triggers a backup first, and stops an older app from
 * restoring a newer file.
 */
export const SCHEMA_VERSION = 12;

const CREATE_SQL = `
CREATE TABLE IF NOT EXISTS gyms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'local',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL REFERENCES gyms(id),
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'desk',
  session_version INTEGER NOT NULL DEFAULT 0,
  local_login_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_gym_email ON users (gym_id, email);
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1,
  gym_name TEXT NOT NULL DEFAULT 'Spring Club',
  currency TEXT NOT NULL DEFAULT 'USD',
  usd_to_lbp_rate INTEGER NOT NULL DEFAULT 89500,
  timezone TEXT NOT NULL DEFAULT 'Asia/Beirut',
  coaches TEXT NOT NULL DEFAULT 'Ghassan Kharrat|Waddad Kharrat|Karl Kharrat',
  admin_password_hash TEXT,
  session_version INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'local',
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1,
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
  gym_id INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  description TEXT,
  duration_days INTEGER NOT NULL,
  price_cents INTEGER NOT NULL,
  class_credits INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1,
  member_id INTEGER NOT NULL REFERENCES members(id),
  plan_id INTEGER NOT NULL REFERENCES plans(id),
  status TEXT NOT NULL DEFAULT 'active',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  frozen_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1,
  member_id INTEGER NOT NULL REFERENCES members(id),
  subscription_id INTEGER REFERENCES subscriptions(id),
  amount_cents INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash',
  note TEXT,
  paid_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  sku TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  quantity_on_hand INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 5,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS stock_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1,
  product_id INTEGER NOT NULL REFERENCES products(id),
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1,
  total_cents INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash',
  note TEXT,
  sold_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS sale_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1,
  sale_id INTEGER NOT NULL REFERENCES sales(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL,
  unit_price_cents INTEGER NOT NULL,
  line_total_cents INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS charges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  member_id INTEGER NOT NULL REFERENCES members(id),
  subscription_id INTEGER REFERENCES subscriptions(id),
  amount_cents INTEGER NOT NULL,
  note TEXT,
  charged_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS refunds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  source_type TEXT NOT NULL,
  source_id INTEGER NOT NULL,
  member_id INTEGER REFERENCES members(id),
  amount_cents INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash',
  tendered_currency TEXT,
  tendered_amount INTEGER,
  usd_to_lbp_rate INTEGER,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  refunded_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS refund_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  refund_id INTEGER NOT NULL REFERENCES refunds(id),
  sale_item_id INTEGER NOT NULL REFERENCES sale_items(id),
  quantity INTEGER NOT NULL,
  restocked INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash',
  tendered_currency TEXT,
  tendered_amount INTEGER,
  usd_to_lbp_rate INTEGER,
  spent_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  voided_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id INTEGER,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS day_closings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  business_date TEXT NOT NULL,
  opening_usd_cents INTEGER NOT NULL,
  opening_lbp INTEGER NOT NULL,
  expected_usd_cents INTEGER NOT NULL,
  expected_lbp INTEGER NOT NULL,
  counted_usd_cents INTEGER NOT NULL,
  counted_lbp INTEGER NOT NULL,
  note TEXT,
  closed_by TEXT NOT NULL,
  closed_at TEXT NOT NULL,
  reopened_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS cash_exchanges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  from_currency TEXT NOT NULL,
  from_amount INTEGER NOT NULL,
  to_amount INTEGER NOT NULL,
  usd_to_lbp_rate INTEGER NOT NULL,
  exchanged_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS check_ins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  member_id INTEGER NOT NULL REFERENCES members(id),
  subscription_id INTEGER,
  result TEXT NOT NULL,
  reason TEXT,
  credit_used INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  checked_in_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS coaches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  name TEXT NOT NULL,
  phone TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS class_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  name TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  capacity INTEGER NOT NULL,
  color TEXT NOT NULL DEFAULT 'brand',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS class_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  class_type_id INTEGER NOT NULL REFERENCES class_types(id),
  coach_id INTEGER REFERENCES coaches(id),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  cancelled_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  session_id INTEGER NOT NULL REFERENCES class_sessions(id),
  member_id INTEGER NOT NULL REFERENCES members(id),
  subscription_id INTEGER,
  status TEXT NOT NULL,
  credit_used INTEGER NOT NULL,
  booked_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL DEFAULT 1 REFERENCES gyms(id),
  member_id INTEGER NOT NULL REFERENCES members(id),
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id),
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS sync_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL REFERENCES gyms(id),
  entity TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  op TEXT NOT NULL DEFAULT 'upsert',
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);
CREATE TABLE IF NOT EXISTS sync_log (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL,
  entity TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_rejections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL,
  entity TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_state (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gym_id INTEGER NOT NULL REFERENCES gyms(id),
  pull_cursor TEXT,
  last_sync_at TEXT,
  last_error TEXT,
  status TEXT NOT NULL DEFAULT 'idle',
  hosted_kind TEXT NOT NULL DEFAULT 'mock'
);
`;

const ALTERS: { table: string; column: string; ddl: string }[] = [
  { table: "settings", column: "coaches", ddl: "ALTER TABLE settings ADD COLUMN coaches TEXT NOT NULL DEFAULT 'Ghassan Kharrat|Waddad Kharrat|Karl Kharrat'" },
  { table: "settings", column: "usd_to_lbp_rate", ddl: "ALTER TABLE settings ADD COLUMN usd_to_lbp_rate INTEGER NOT NULL DEFAULT 89500" },
  { table: "settings", column: "gym_id", ddl: "ALTER TABLE settings ADD COLUMN gym_id INTEGER NOT NULL DEFAULT 1" },
  { table: "settings", column: "mode", ddl: "ALTER TABLE settings ADD COLUMN mode TEXT NOT NULL DEFAULT 'local'" },
  { table: "settings", column: "updated_at", ddl: "ALTER TABLE settings ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''" },
  { table: "members", column: "gym_id", ddl: "ALTER TABLE members ADD COLUMN gym_id INTEGER NOT NULL DEFAULT 1" },
  { table: "plans", column: "gym_id", ddl: "ALTER TABLE plans ADD COLUMN gym_id INTEGER NOT NULL DEFAULT 1" },
  { table: "plans", column: "updated_at", ddl: "ALTER TABLE plans ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''" },
  { table: "subscriptions", column: "gym_id", ddl: "ALTER TABLE subscriptions ADD COLUMN gym_id INTEGER NOT NULL DEFAULT 1" },
  { table: "subscriptions", column: "updated_at", ddl: "ALTER TABLE subscriptions ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''" },
  { table: "payments", column: "gym_id", ddl: "ALTER TABLE payments ADD COLUMN gym_id INTEGER NOT NULL DEFAULT 1" },
  { table: "payments", column: "updated_at", ddl: "ALTER TABLE payments ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''" },
  { table: "products", column: "gym_id", ddl: "ALTER TABLE products ADD COLUMN gym_id INTEGER NOT NULL DEFAULT 1" },
  { table: "products", column: "updated_at", ddl: "ALTER TABLE products ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''" },
  { table: "stock_moves", column: "gym_id", ddl: "ALTER TABLE stock_moves ADD COLUMN gym_id INTEGER NOT NULL DEFAULT 1" },
  { table: "stock_moves", column: "updated_at", ddl: "ALTER TABLE stock_moves ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''" },
  { table: "sales", column: "gym_id", ddl: "ALTER TABLE sales ADD COLUMN gym_id INTEGER NOT NULL DEFAULT 1" },
  { table: "sales", column: "updated_at", ddl: "ALTER TABLE sales ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''" },
  { table: "sale_items", column: "gym_id", ddl: "ALTER TABLE sale_items ADD COLUMN gym_id INTEGER NOT NULL DEFAULT 1" },
  { table: "sale_items", column: "updated_at", ddl: "ALTER TABLE sale_items ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''" },
  { table: "settings", column: "session_version", ddl: "ALTER TABLE settings ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0" },
  { table: "users", column: "session_version", ddl: "ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0" },
  { table: "users", column: "local_login_at", ddl: "ALTER TABLE users ADD COLUMN local_login_at TEXT" },
  { table: "settings", column: "timezone", ddl: "ALTER TABLE settings ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Asia/Beirut'" },
  { table: "settings", column: "reminder_template", ddl: `ALTER TABLE settings ADD COLUMN reminder_template TEXT NOT NULL DEFAULT '${DEFAULT_REMINDER_TEMPLATE}'` },
  { table: "settings", column: "default_country_code", ddl: `ALTER TABLE settings ADD COLUMN default_country_code TEXT NOT NULL DEFAULT '${DEFAULT_COUNTRY_CODE}'` },
  { table: "payments", column: "tendered_currency", ddl: "ALTER TABLE payments ADD COLUMN tendered_currency TEXT" },
  { table: "payments", column: "tendered_amount", ddl: "ALTER TABLE payments ADD COLUMN tendered_amount INTEGER" },
  { table: "payments", column: "usd_to_lbp_rate", ddl: "ALTER TABLE payments ADD COLUMN usd_to_lbp_rate INTEGER" },
  { table: "sales", column: "tendered_currency", ddl: "ALTER TABLE sales ADD COLUMN tendered_currency TEXT" },
  { table: "sales", column: "tendered_amount", ddl: "ALTER TABLE sales ADD COLUMN tendered_amount INTEGER" },
  { table: "sales", column: "usd_to_lbp_rate", ddl: "ALTER TABLE sales ADD COLUMN usd_to_lbp_rate INTEGER" },
  { table: "products", column: "cost_cents", ddl: "ALTER TABLE products ADD COLUMN cost_cents INTEGER" },
  { table: "sale_items", column: "unit_cost_cents", ddl: "ALTER TABLE sale_items ADD COLUMN unit_cost_cents INTEGER" },
  { table: "members", column: "check_in_code", ddl: "ALTER TABLE members ADD COLUMN check_in_code TEXT" },
  { table: "subscriptions", column: "credits_total", ddl: "ALTER TABLE subscriptions ADD COLUMN credits_total INTEGER" },
];

/**
 * A settings row must exist. It is dated 1970 so that any real settings, for
 * example from the cloud, win over these defaults. Nothing is ever deleted.
 */
const BASE_ROWS_SQL = `
INSERT INTO settings (gym_id, updated_at)
SELECT 1, '1970-01-01T00:00:00.000Z'
WHERE NOT EXISTS (SELECT 1 FROM settings)
`;

/**
 * One "Opening balance" movement per product for stock that has no history.
 * The id comes from the product, so desk and server create the same row.
 */
const OPENING_STOCK_SQL = `
INSERT OR IGNORE INTO stock_moves (id, gym_id, product_id, delta, reason, created_at, updated_at)
SELECT 562949953421312 + p.id, p.gym_id, p.id,
  p.quantity_on_hand - coalesce((SELECT sum(delta) FROM stock_moves m WHERE m.product_id = p.id), 0),
  'Opening balance', p.created_at, p.created_at
FROM products p
WHERE p.quantity_on_hand <> coalesce((SELECT sum(delta) FROM stock_moves m WHERE m.product_id = p.id), 0)
`;

/**
 * A payment with no record of what was handed over was taken before charges
 * existed, when the full price was always recorded as paid. Give each one its
 * charge. The id comes from the payment, so desk and server agree.
 */
const CHARGE_BACKFILL_SQL = `
INSERT OR IGNORE INTO charges (id, gym_id, member_id, subscription_id, amount_cents, note, charged_at, created_at, updated_at)
SELECT 562949953421312 + p.id, p.gym_id, p.member_id, p.subscription_id, p.amount_cents, p.note, p.paid_at, p.created_at, p.created_at
FROM payments p
WHERE p.tendered_currency IS NULL
`;

/** Server only: tell desks about backfilled charges. */
const CHARGE_LOG_SQL = `
INSERT INTO sync_log (gym_id, entity, entity_id, created_at)
SELECT c.gym_id, 'charges', c.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM charges c
WHERE c.id >= 562949953421312
  AND NOT EXISTS (SELECT 1 FROM sync_log l WHERE l.entity = 'charges' AND l.entity_id = c.id)
`;

/** Run once, when the column is added: old subscriptions get their plan's. */
const CREDITS_BACKFILL_SQL = `
UPDATE subscriptions
SET credits_total = (SELECT class_credits FROM plans WHERE plans.id = subscriptions.plan_id)
`;

const RANDOM_LETTER = `substr('${CODE_ALPHABET}', abs(random()) % ${CODE_ALPHABET.length} + 1, 1)`;

/**
 * Give members made before check-in a code. A desk that syncs leaves this to
 * the server, so that two devices cannot invent different ones.
 */
const CODE_BACKFILL_SQL = `
UPDATE members SET check_in_code = ${Array(CODE_LENGTH).fill(RANDOM_LETTER).join(" || ")}
WHERE check_in_code IS NULL
`;

/** Server only: log first, while the members without a code can be told apart. */
const CODE_LOG_SQL = `
INSERT INTO sync_log (gym_id, entity, entity_id, created_at)
SELECT gym_id, 'members', id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM members WHERE check_in_code IS NULL
`;

/**
 * The coaches once kept as "A|B|C" in the settings become rows. The id comes
 * from the position, so every device makes the same ones, and they are dated
 * 1970 so that any later edit wins.
 */
const COACH_BACKFILL_SQL = `
INSERT OR IGNORE INTO coaches (id, gym_id, name, active, created_at, updated_at)
WITH RECURSIVE split(gym_id, position, name, rest) AS (
  SELECT gym_id, 0, '', coaches || '|' FROM settings
  UNION ALL
  SELECT gym_id, position + 1,
    trim(substr(rest, 1, instr(rest, '|') - 1)), substr(rest, instr(rest, '|') + 1)
  FROM split WHERE rest <> ''
)
SELECT 562949953421312 + position, gym_id, name, 1,
  '1970-01-01T00:00:00.000Z', '1970-01-01T00:00:00.000Z'
FROM split WHERE name <> ''
`;

/** Server only. */
const COACH_LOG_SQL = `
INSERT INTO sync_log (gym_id, entity, entity_id, created_at)
SELECT c.gym_id, 'coaches', c.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM coaches c
WHERE NOT EXISTS (SELECT 1 FROM sync_log l WHERE l.entity = 'coaches' AND l.entity_id = c.id)
`;

/**
 * On a server with no change log yet, number every existing row, parents first.
 */
const SYNC_LOG_BACKFILL_SQL = `
INSERT INTO sync_log (gym_id, entity, entity_id, created_at)
SELECT gym_id, entity, id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM (
  SELECT 0 AS rank, id AS gym_id, 'gyms' AS entity, id FROM gyms
  UNION ALL SELECT 1, gym_id, 'settings', id FROM settings
  UNION ALL SELECT 2, gym_id, 'users', id FROM users
  UNION ALL SELECT 3, gym_id, 'members', id FROM members
  UNION ALL SELECT 4, gym_id, 'plans', id FROM plans
  UNION ALL SELECT 5, gym_id, 'subscriptions', id FROM subscriptions
  UNION ALL SELECT 6, gym_id, 'payments', id FROM payments
  UNION ALL SELECT 7, gym_id, 'products', id FROM products
  UNION ALL SELECT 8, gym_id, 'stock_moves', id FROM stock_moves
  UNION ALL SELECT 9, gym_id, 'sales', id FROM sales
  UNION ALL SELECT 10, gym_id, 'sale_items', id FROM sale_items
  UNION ALL SELECT 11, gym_id, 'reminders', id FROM reminders
  UNION ALL SELECT 5, gym_id, 'charges', id FROM charges
  UNION ALL SELECT 12, gym_id, 'refunds', id FROM refunds
  UNION ALL SELECT 13, gym_id, 'refund_items', id FROM refund_items
  UNION ALL SELECT 14, gym_id, 'expenses', id FROM expenses
  UNION ALL SELECT 15, gym_id, 'audit_log', id FROM audit_log
  UNION ALL SELECT 16, gym_id, 'day_closings', id FROM day_closings
  UNION ALL SELECT 17, gym_id, 'cash_exchanges', id FROM cash_exchanges
  UNION ALL SELECT 18, gym_id, 'check_ins', id FROM check_ins
  UNION ALL SELECT 19, gym_id, 'coaches', id FROM coaches
  UNION ALL SELECT 20, gym_id, 'class_types', id FROM class_types
  UNION ALL SELECT 21, gym_id, 'class_sessions', id FROM class_sessions
  UNION ALL SELECT 22, gym_id, 'bookings', id FROM bookings
)
WHERE NOT EXISTS (SELECT 1 FROM sync_log)
ORDER BY rank, id
`;

/** Runs after ALTERS: old databases have no `gym_id` until then. */
const INDEX_SQL = `
CREATE INDEX IF NOT EXISTS members_gym_name ON members (gym_id, full_name);
CREATE INDEX IF NOT EXISTS subs_gym_status_end ON subscriptions (gym_id, status, end_date);
CREATE INDEX IF NOT EXISTS subs_member ON subscriptions (member_id, created_at);
CREATE INDEX IF NOT EXISTS payments_gym_paid ON payments (gym_id, paid_at);
CREATE INDEX IF NOT EXISTS payments_member ON payments (member_id, paid_at);
CREATE INDEX IF NOT EXISTS sales_gym_sold ON sales (gym_id, sold_at);
CREATE INDEX IF NOT EXISTS sale_items_sale ON sale_items (sale_id);
CREATE INDEX IF NOT EXISTS stock_moves_product ON stock_moves (product_id);
CREATE INDEX IF NOT EXISTS charges_member ON charges (member_id, charged_at);
CREATE INDEX IF NOT EXISTS sync_log_entity ON sync_log (entity, entity_id);
CREATE INDEX IF NOT EXISTS refunds_gym_at ON refunds (gym_id, refunded_at);
CREATE INDEX IF NOT EXISTS refunds_source ON refunds (source_type, source_id);
CREATE INDEX IF NOT EXISTS refunds_member ON refunds (member_id);
CREATE INDEX IF NOT EXISTS refund_items_refund ON refund_items (refund_id);
CREATE INDEX IF NOT EXISTS refund_items_item ON refund_items (sale_item_id);
CREATE INDEX IF NOT EXISTS expenses_gym_at ON expenses (gym_id, spent_at);
CREATE INDEX IF NOT EXISTS audit_gym_at ON audit_log (gym_id, created_at);
CREATE INDEX IF NOT EXISTS audit_gym_actor ON audit_log (gym_id, actor_email);
CREATE INDEX IF NOT EXISTS audit_gym_action ON audit_log (gym_id, action);
CREATE INDEX IF NOT EXISTS subs_member_state ON subscriptions (member_id, status, end_date);
CREATE INDEX IF NOT EXISTS charges_balance ON charges (gym_id, member_id, amount_cents);
CREATE INDEX IF NOT EXISTS payments_balance ON payments (gym_id, member_id, amount_cents);
CREATE INDEX IF NOT EXISTS exchanges_gym_at ON cash_exchanges (gym_id, exchanged_at);
CREATE UNIQUE INDEX IF NOT EXISTS members_code ON members (gym_id, check_in_code);
CREATE INDEX IF NOT EXISTS check_ins_member ON check_ins (member_id, checked_in_at);
CREATE INDEX IF NOT EXISTS check_ins_gym_at ON check_ins (gym_id, checked_in_at);
CREATE INDEX IF NOT EXISTS check_ins_credit ON check_ins (subscription_id) WHERE credit_used = 1;
CREATE INDEX IF NOT EXISTS sessions_gym_at ON class_sessions (gym_id, starts_at);
CREATE INDEX IF NOT EXISTS bookings_session ON bookings (session_id);
CREATE INDEX IF NOT EXISTS bookings_member ON bookings (member_id);
CREATE INDEX IF NOT EXISTS bookings_credit ON bookings (subscription_id) WHERE credit_used = 1;
CREATE INDEX IF NOT EXISTS reminders_subscription ON reminders (subscription_id);
CREATE INDEX IF NOT EXISTS sync_log_gym_seq ON sync_log (gym_id, seq);
`;

function columnNames(sqlite: Database.Database, table: string) {
  return (
    sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
  ).map((c) => c.name);
}

function tableExists(sqlite: Database.Database, table: string) {
  const row = sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    )
    .get(table) as { name: string } | undefined;
  return Boolean(row);
}

/** Convert offset timestamps; the instant stays the same, so it can repeat. */
function normaliseTimestamps(sqlite: Database.Database) {
  let converted = 0;
  for (const [table, columns] of Object.entries(TIMESTAMP_COLUMNS)) {
    for (const column of columns) {
      const rows = sqlite
        .prepare(`SELECT id, ${column} AS value FROM ${table} WHERE ${column} GLOB ?`)
        .all(HAS_OFFSET) as { id: number; value: string }[];
      if (!rows.length) continue;
      const update = sqlite.prepare(`UPDATE ${table} SET ${column} = ? WHERE id = ?`);
      for (const row of rows) update.run(toUtc(row.value), row.id);
      converted += rows.length;
    }
  }
  // Cursors are compared as text, so start over after a change of format.
  if (converted) sqlite.exec("UPDATE sync_state SET pull_cursor = NULL");
}

/**
 * Several processes can open one database at once (the build's workers, or a
 * second copy of the app), so the whole upgrade holds the write lock: the
 * others wait, then find nothing left to do.
 */
export function migrateSqlite(
  sqlite: Database.Database,
  options: { server?: boolean } = {},
) {
  sqlite.transaction(() => upgrade(sqlite, options)).immediate();
}

function upgrade(
  sqlite: Database.Database,
  { server = false }: { server?: boolean },
) {
  sqlite.exec(CREATE_SQL);

  for (const alter of ALTERS) {
    if (!tableExists(sqlite, alter.table)) continue;
    const cols = columnNames(sqlite, alter.table);
    if (!cols.includes(alter.column)) {
      sqlite.exec(alter.ddl);
      if (alter.column === "credits_total") sqlite.exec(CREDITS_BACKFILL_SQL);
    }
  }
  sqlite.exec(INDEX_SQL);

  const now = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO gyms (id, name, mode, created_at) VALUES (1, 'Spring Club', 'local', ?)`,
    )
    .run(now);

  const gymCount = sqlite
    .prepare("SELECT count(*) as c FROM gyms")
    .get() as { c: number };
  if (!gymCount.c) {
    sqlite
      .prepare(
        `INSERT INTO gyms (name, mode, created_at) VALUES ('Spring Club', 'local', ?)`,
      )
      .run(now);
  }

  sqlite.exec(`
    UPDATE settings SET gym_id = 1 WHERE gym_id IS NULL OR gym_id = 0;
    UPDATE members SET gym_id = 1 WHERE gym_id IS NULL OR gym_id = 0;
    UPDATE plans SET gym_id = 1 WHERE gym_id IS NULL OR gym_id = 0;
    UPDATE subscriptions SET gym_id = 1 WHERE gym_id IS NULL OR gym_id = 0;
    UPDATE payments SET gym_id = 1 WHERE gym_id IS NULL OR gym_id = 0;
    UPDATE products SET gym_id = 1 WHERE gym_id IS NULL OR gym_id = 0;
    UPDATE stock_moves SET gym_id = 1 WHERE gym_id IS NULL OR gym_id = 0;
    UPDATE sales SET gym_id = 1 WHERE gym_id IS NULL OR gym_id = 0;
    UPDATE sale_items SET gym_id = 1 WHERE gym_id IS NULL OR gym_id = 0;
    UPDATE plans SET updated_at = created_at WHERE updated_at IS NULL OR updated_at = '';
    UPDATE subscriptions SET updated_at = created_at WHERE updated_at IS NULL OR updated_at = '';
    UPDATE payments SET updated_at = created_at WHERE updated_at IS NULL OR updated_at = '';
    UPDATE products SET updated_at = created_at WHERE updated_at IS NULL OR updated_at = '';
    UPDATE stock_moves SET updated_at = created_at WHERE updated_at IS NULL OR updated_at = '';
    UPDATE sales SET updated_at = created_at WHERE updated_at IS NULL OR updated_at = '';
    UPDATE sale_items SET updated_at = COALESCE((SELECT created_at FROM sales WHERE sales.id = sale_items.sale_id), '') WHERE updated_at IS NULL OR updated_at = '';
    UPDATE settings SET updated_at = '${now}' WHERE updated_at IS NULL OR updated_at = '';
  `);

  sqlite.exec(BASE_ROWS_SQL);
  normaliseTimestamps(sqlite);
  sqlite.exec(OPENING_STOCK_SQL);
  sqlite.exec(CHARGE_BACKFILL_SQL);
  sqlite.exec(COACH_BACKFILL_SQL);
  const { mode } = sqlite.prepare("SELECT mode FROM settings LIMIT 1").get() as {
    mode: string;
  };
  if (!server && mode !== "cloud") sqlite.exec(CODE_BACKFILL_SQL);

  const sync = sqlite
    .prepare("SELECT id FROM sync_state WHERE gym_id = 1")
    .get();
  if (!sync) {
    sqlite
      .prepare(
        `INSERT INTO sync_state (gym_id, status, hosted_kind) VALUES (1, 'idle', 'mock')`,
      )
      .run();
  }
  sqlite.pragma(`user_version = ${SCHEMA_VERSION}`);
}

export const MIGRATE_SQL = CREATE_SQL;
export const MIGRATE_COACHES = COACH_BACKFILL_SQL;
export const MIGRATE_COACH_LOG = COACH_LOG_SQL;
export const MIGRATE_CREDITS = CREDITS_BACKFILL_SQL;
export const MIGRATE_CODE_LOG = CODE_LOG_SQL;
export const MIGRATE_CODES = CODE_BACKFILL_SQL;
export const MIGRATE_ALTERS = ALTERS;
export const MIGRATE_INDEXES = INDEX_SQL;
export const MIGRATE_BASE_ROWS = BASE_ROWS_SQL;
export const MIGRATE_OPENING_STOCK = OPENING_STOCK_SQL;
export const MIGRATE_SYNC_LOG = SYNC_LOG_BACKFILL_SQL;
export const MIGRATE_CHARGES = CHARGE_BACKFILL_SQL;
export const MIGRATE_CHARGE_LOG = CHARGE_LOG_SQL;
