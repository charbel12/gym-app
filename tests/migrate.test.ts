import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { migrateSqlite } from "@/db/migrate";

describe("migrateSqlite", () => {
  it("runs twice without error", () => {
    const sqlite = new Database(":memory:");
    migrateSqlite(sqlite);
    expect(() => migrateSqlite(sqlite)).not.toThrow();
    sqlite.close();
  });
});

describe("migrateSqlite on an old database", () => {
  it("adds gym_id before creating the indexes that use it", () => {
    const sqlite = new Database(":memory:");
    sqlite.exec(`
      CREATE TABLE members (id INTEGER PRIMARY KEY, full_name TEXT NOT NULL,
        email TEXT, phone TEXT, notes TEXT, status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE sales (id INTEGER PRIMARY KEY, total_cents INTEGER NOT NULL,
        method TEXT NOT NULL DEFAULT 'cash', note TEXT, sold_at TEXT NOT NULL,
        created_at TEXT NOT NULL);
      INSERT INTO members (full_name, created_at, updated_at)
        VALUES ('Old member', '2025-01-01', '2025-01-01');
    `);
    migrateSqlite(sqlite);
    expect(sqlite.prepare("SELECT gym_id FROM members").get()).toEqual({
      gym_id: 1,
    });
    const indexes = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
      .all() as { name: string }[];
    expect(indexes.map((i) => i.name)).toContain("members_gym_name");
    sqlite.close();
  });
});

describe("migrating older data", () => {
  it("converts offsets to UTC and records opening stock, once", () => {
    const sqlite = new Database(":memory:");
    migrateSqlite(sqlite);
    sqlite.exec(`
      INSERT INTO products (id, name, sku, price_cents, quantity_on_hand, created_at, updated_at)
        VALUES (3, 'Water', 'W', 100, 12, '2026-01-01T10:00:00+02:00', '2026-01-01T10:00:00+02:00');
      INSERT INTO stock_moves (id, product_id, delta, reason, created_at, updated_at)
        VALUES (1, 3, -2, 'Sale', '2026-01-02T00:30:00+02:00', '2026-01-02T00:30:00+02:00');
      UPDATE sync_state SET pull_cursor = '2026-01-02T00:30:00+02:00';
    `);
    migrateSqlite(sqlite);
    migrateSqlite(sqlite);
    expect(
      sqlite.prepare("SELECT created_at FROM stock_moves WHERE id = 1").get(),
    ).toEqual({ created_at: "2026-01-01T22:30:00.000Z" });
    expect(
      sqlite.prepare("SELECT sum(delta) AS total, count(*) AS n FROM stock_moves").get(),
    ).toEqual({ total: 12, n: 2 });
    expect(sqlite.prepare("SELECT pull_cursor FROM sync_state").get()).toEqual({
      pull_cursor: null,
    });
    sqlite.close();
  });
});
