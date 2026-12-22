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
