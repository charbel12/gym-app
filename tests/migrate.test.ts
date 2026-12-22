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
