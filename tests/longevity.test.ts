/** What only shows up after years of use. */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let q: typeof import("@/data/queries");
let backup: typeof import("@/data/backup");

beforeAll(async () => {
  ctx = await createTestDb();
  q = await import("@/data/queries");
  backup = await import("@/data/backup");
  await (await import("@/db/seed")).seedDatabase();
});
afterAll(() => ctx.cleanup());

describe("member filter counts", () => {
  it("match what each filter lists", async () => {
    const counts = await q.countMembersByFilter();
    expect(counts.all).toBeGreaterThan(0);
    for (const filter of q.MEMBER_FILTERS) {
      const list = await q.listMembers(undefined, 1, filter);
      expect([filter, counts[filter]]).toEqual([filter, list.total]);
    }
  });
});

describe("activity filters", () => {
  it("offer each person and action once, in order", async () => {
    const { getLocalDb } = await import("@/db");
    const add = getLocalDb().$client.prepare(
      `INSERT INTO audit_log (actor_email, actor_role, action, entity, summary, created_at)
       VALUES (?, 'desk', ?, 'sales', 'x', '2026-01-01T00:00:00.000Z')`,
    );
    for (const [who, what] of [["b@x", "sale"], ["a@x", "sale"], ["b@x", "refund"]]) {
      add.run(who, what);
    }
    const { people, actions } = await q.listActivity({});
    for (const list of [people, actions]) {
      expect(list).toEqual([...new Set(list)].sort());
    }
    expect(people).toEqual(expect.arrayContaining(["a@x", "b@x"]));
    expect(actions).toEqual(expect.arrayContaining(["refund", "sale"]));
  });
});

describe("second backup folder", () => {
  it("is pruned like the first, and keeps other files", async () => {
    const usb = path.join(ctx.dir, "usb");
    fs.mkdirSync(usb);
    const old = (n: number) => `gym-manual-2020-01-0${n}.sqlite`;
    for (let n = 1; n <= 7; n++) fs.writeFileSync(path.join(usb, old(n)), "");
    fs.writeFileSync(path.join(usb, "holiday.jpg"), "");

    expect(backup.setSecondFolder(usb)).toBeNull();
    await backup.backupNow();

    const left = fs.readdirSync(usb);
    expect(left).toContain("holiday.jpg");
    expect(left.filter((n) => n.startsWith("gym-manual-"))).toHaveLength(5);
    expect(backup.readBackupOptions().copyError).toBeNull();
  });
});
