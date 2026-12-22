import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let sync: typeof import("@/data/sync");
let local: typeof import("@/db/local");
let schema: typeof import("@/db/schema");

beforeAll(async () => {
  ctx = await createTestDb();
  sync = await import("@/data/sync");
  local = await import("@/db/local");
  schema = await import("@/db/schema");
});
afterAll(() => ctx.cleanup());

function change(fullName: string, updatedAt: string, gymId = 1) {
  return {
    entity: "members" as const,
    entityId: 5000,
    op: "upsert" as const,
    updatedAt,
    payload: {
      id: 5000,
      gymId,
      fullName,
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt,
    },
  };
}

const names = () =>
  local
    .getLocalDb()
    .select()
    .from(schema.members)
    .all()
    .map((row) => row.fullName);

describe("applyChanges", () => {
  it("applies a newer row and ignores an older one", async () => {
    const db = local.getLocalDb();
    await sync.applyChanges(db, [change("First", "2026-02-01T00:00:00.000Z")]);
    await sync.applyChanges(db, [change("Newer", "2026-03-01T00:00:00.000Z")]);
    await sync.applyChanges(db, [change("Older", "2026-01-15T00:00:00.000Z")]);
    expect(names()).toEqual(["Newer"]);
  });

  it("rejects a row from another gym", async () => {
    await expect(
      sync.applyChanges(local.getLocalDb(), [
        change("Intruder", "2026-04-01T00:00:00.000Z", 2),
      ]),
    ).rejects.toThrow("outside gym 1");
  });
});
