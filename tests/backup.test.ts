import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "./helpers/db";
import { CSV_BOM, csvRow } from "@/lib/csv";
import { receiptNumber } from "@/lib/receipt";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let m: typeof import("@/data/mutations");
let backup: typeof import("@/data/backup");
let restore: typeof import("@/db/restore");
let dir: string;

beforeAll(async () => {
  ctx = await createTestDb();
  m = await import("@/data/mutations");
  backup = await import("@/data/backup");
  restore = await import("@/db/restore");
  dir = (await import("@/db/paths")).getDataDir();
  await m.createMember({ fullName: "ليلى ناصيف", phone: "+961 70 123 456" });
});
afterAll(() => ctx.cleanup());

const names = (file: string) => {
  const db = new Database(file, { readonly: true });
  const rows = db.prepare("SELECT full_name AS n FROM members ORDER BY id").all();
  db.close();
  return (rows as { n: string }[]).map((r) => r.n);
};

/** A data folder of its own, so a swap does not touch the open database. */
function folder(name: string) {
  const target = path.join(dir, name);
  fs.mkdirSync(target, { recursive: true });
  return target;
}

async function copyAs(file: string) {
  const saved = await backup.createBackup("gym-manual-copy.sqlite");
  fs.copyFileSync(saved, file);
}

describe("backup", () => {
  it("includes what was just written", async () => {
    const file = await backup.createBackup("gym-manual-one.sqlite");
    expect(names(file)).toEqual(["ليلى ناصيف"]);
    expect(fs.existsSync(`${file}.part`)).toBe(false);
    expect(backup.daysSinceBackup()).toBe(0);
  });

  it("makes one a day and copies it to the second folder", async () => {
    const second = folder("usb");
    expect(backup.setSecondFolder("relative")).toBeTruthy();
    expect(backup.setSecondFolder(second)).toBeNull();
    await backup.dailyBackup("2026-12-22");
    await backup.dailyBackup("2026-12-22");
    expect(fs.readdirSync(second)).toEqual(["gym-2026-12-22.sqlite"]);
    backup.setSecondFolder("");
  });

  it("keeps 14 days and 6 months", () => {
    const days = Array.from({ length: 300 }, (_, i) =>
      new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
    ).map((d) => `gym-${d}.sqlite`);
    const keep = backup.dailiesToKeep(days);
    expect([...keep].filter((n) => n.startsWith("gym-2026-10"))).toHaveLength(14);
    expect(keep.has("gym-2026-05-31.sqlite")).toBe(true);
    expect(keep.has("gym-2026-04-30.sqlite")).toBe(false);
  });

  it("is not reachable through a made-up name", () => {
    expect(backup.backupPath("../gym.sqlite")).toBeNull();
    expect(backup.backupPath("gym-../../x.sqlite")).toBeNull();
  });
});

describe("restore", () => {
  it("swaps the chosen file in and keeps what it replaced", async () => {
    const data = folder("swap");
    await copyAs(path.join(data, "gym.sqlite"));
    await copyAs(path.join(data, restore.PENDING_FILE));
    const chosen = new Database(path.join(data, restore.PENDING_FILE));
    chosen.exec("UPDATE members SET full_name = 'From the backup'");
    chosen.close();

    restore.applyPendingRestore(data);
    expect(names(path.join(data, "gym.sqlite"))).toEqual(["From the backup"]);
    const [kept] = fs.readdirSync(path.join(data, "backups"));
    expect(names(path.join(data, "backups", kept))).toEqual(["ليلى ناصيف"]);
  });

  it("keeps the current data when the chosen file is damaged", async () => {
    const data = folder("damaged");
    await copyAs(path.join(data, "gym.sqlite"));
    fs.writeFileSync(path.join(data, restore.PENDING_FILE), "not a database");
    restore.applyPendingRestore(data);
    expect(names(path.join(data, "gym.sqlite"))).toEqual(["ليلى ناصيف"]);
  });

  it("recovers when interrupted between the two renames", async () => {
    const data = folder("half");
    await copyAs(path.join(data, "gym.before-restore.sqlite"));
    restore.applyPendingRestore(data);
    expect(names(path.join(data, "gym.sqlite"))).toEqual(["ليلى ناصيف"]);
  });

  it("refuses a damaged file, another app's file and a newer one", async () => {
    const file = path.join(dir, "bad.sqlite");
    fs.writeFileSync(file, "junk".repeat(100));
    expect(() => backup.stageRestore(fs.readFileSync(file))).toThrow(/damaged/);

    fs.rmSync(file);
    const other = new Database(file);
    other.exec("CREATE TABLE notes (text)");
    other.close();
    expect(() => restore.inspectDatabase(file)).toThrow(/not a Spring Club/);

    await copyAs(file);
    const newer = new Database(file);
    newer.pragma("user_version = 999");
    newer.close();
    expect(() => restore.inspectDatabase(file)).toThrow(/newer version/);
  });

  it("backs up before an update changes an older database", async () => {
    const data = folder("old");
    const file = path.join(data, "gym.sqlite");
    await copyAs(file);
    const old = new Database(file);
    old.pragma("user_version = 0");
    restore.backupBeforeMigration(old, data);
    old.close();
    expect(fs.readdirSync(path.join(data, "backups"))[0]).toMatch(/premigrate/);
  });
});

describe("export", () => {
  it("defuses formulas and keeps Arabic and phone numbers", () => {
    expect(csvRow(["=1+1", "+961 70", "@x", "-2", -2, 'a,"b"'])).toBe(
      "'=1+1,'+961 70,'@x,'-2,-2,\"a,\"\"b\"\"\"\r\n",
    );
    expect(CSV_BOM).toBe("\uFEFF");
  });

  it("streams the members with their names intact", async () => {
    const { exportRows } = await import("@/data/export");
    const { rows } = await exportRows("members", new URLSearchParams());
    const all = [];
    for await (const row of rows) all.push(row);
    expect(all).toHaveLength(1);
    expect(all[0].slice(0, 2)).toEqual(["ليلى ناصيف", "+961 70 123 456"]);
  });

  it("numbers receipts from the date and the last digits", () => {
    expect(receiptNumber("2026-12-22", 1234567)).toBe("20261222-34567");
  });
});
