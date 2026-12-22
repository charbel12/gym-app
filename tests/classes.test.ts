import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb } from "./helpers/db";
import { addDays, gymDate } from "@/lib/dates";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let m: typeof import("@/data/mutations");
let q: typeof import("@/data/queries");
let s: typeof import("@/db/schema");
let policy: typeof import("@/data/sync-policy");
let db: import("@/db").AppDb;
let today: string;
let pack: number;
let typeId: number;
let next = 0;

const desk = { email: "desk@gym.test", role: "desk" as const };

beforeAll(async () => {
  ctx = await createTestDb();
  m = await import("@/data/mutations");
  q = await import("@/data/queries");
  s = await import("@/db/schema");
  policy = await import("@/data/sync-policy");
  db = await (await import("@/db")).getOperationalDb();
  today = await q.getToday();
  await m.createPlan({
    name: "Pack",
    durationDays: 30,
    price: "80",
    classCredits: "3",
  });
  pack = (await q.listPlans())[0].id;
  await m.saveClassType({ name: "Spin", durationMinutes: 45, capacity: 1 });
  typeId = (await q.listClassTypes())[0].id;
});
afterAll(() => {
  vi.useRealTimers();
  ctx.cleanup();
});

async function join() {
  const result = await m.createMember({
    fullName: `Rider ${++next}`,
    planId: pack,
  });
  if (!("memberId" in result)) throw new Error(result.error);
  return result.memberId;
}

/** A class `days` from today, returned by id. */
async function session(days: number, time = "18:00") {
  const before = new Set(
    db
      .select()
      .from(s.classSessions)
      .all()
      .map((r) => r.id),
  );
  const result = await m.scheduleClass({
    classTypeId: typeId,
    date: addDays(today, days),
    time,
  });
  if ("error" in result) throw new Error(result.error);
  return db
    .select()
    .from(s.classSessions)
    .all()
    .find((r) => !before.has(r.id))!.id;
}

const booking = (sessionId: number, memberId: number) =>
  db
    .select()
    .from(s.bookings)
    .all()
    .find((b) => b.sessionId === sessionId && b.memberId === memberId)!;

async function left(memberId: number) {
  const subs = await q.getMemberSubscriptions([memberId]);
  return (await q.getCreditsLeft(subs)).get(subs[0].id);
}

describe("booking", () => {
  it("fills the last place, then queues without charging", async () => {
    const id = await session(2);
    const [one, two] = [await join(), await join()];
    expect(await m.bookClass({ sessionId: id, memberId: one })).toMatchObject({
      waitlisted: false,
    });
    expect(await left(one)).toBe(2);
    expect(await m.bookClass({ sessionId: id, memberId: two })).toMatchObject({
      waitlisted: true,
    });
    expect(await left(two)).toBe(3);
    expect(
      await m.bookClass({ sessionId: id, memberId: one }),
    ).toHaveProperty("error");

    const waiting = booking(id, two).id;
    expect(await m.confirmWaiting({ bookingId: waiting })).toHaveProperty(
      "error",
    );
    await m.updateBooking({
      bookingId: booking(id, one).id,
      status: "cancelled",
    });
    expect(await left(one)).toBe(3);
    expect(await m.confirmWaiting({ bookingId: waiting })).toEqual({
      ok: true,
    });
    expect(await left(two)).toBe(2);
  });

  it("keeps the credit on a late cancel or a no-show", async () => {
    const soon = await session(1);
    const late = await join();
    await m.bookClass({ sessionId: soon, memberId: late });
    db.update(s.classSessions)
      .set({ startsAt: new Date(Date.now() + 3 * 3_600_000).toISOString() })
      .where(eq(s.classSessions.id, soon))
      .run();
    await m.updateBooking({
      bookingId: booking(soon, late).id,
      status: "cancelled",
    });
    expect(await left(late)).toBe(2);

    const other = await session(3);
    const absent = await join();
    await m.bookClass({ sessionId: other, memberId: absent });
    await m.updateBooking({
      bookingId: booking(other, absent).id,
      status: "no_show",
    });
    expect(await left(absent)).toBe(2);
  });

  it("returns every credit when the class is cancelled", async () => {
    const id = await session(4);
    const one = await join();
    await m.bookClass({ sessionId: id, memberId: one });
    expect(await m.cancelClass(id, desk)).toHaveProperty("error");
    expect(await m.cancelClass(id)).toEqual({ ok: true });
    expect(await left(one)).toBe(3);
  });

  it("refuses a class after the membership ends, and no credits", async () => {
    const one = await join();
    const far = await session(45);
    expect(await m.bookClass({ sessionId: far, memberId: one })).toEqual({
      error: `The membership ends on ${addDays(today, 30)}, before this class`,
    });

    db.update(s.subscriptions)
      .set({ creditsTotal: 0 })
      .where(eq(s.subscriptions.memberId, one))
      .run();
    const near = await session(5);
    expect(await m.bookClass({ sessionId: near, memberId: one })).toEqual({
      error: "No classes left",
    });
    expect(
      await m.bookClass({
        sessionId: near,
        memberId: one,
        reason: "Paying at the door",
      }),
    ).toHaveProperty("ok");
    expect(booking(near, one).creditUsed).toBe(false);
  });

  it("charges a class day once, booked or walked in", async () => {
    const id = await session(0, "23:59");
    const booked = await join();
    await m.bookClass({ sessionId: id, memberId: booked });
    const answer = await m.checkIn({ memberId: booked });
    expect(answer).toMatchObject({ result: { title: "Welcome" } });
    expect(booking(id, booked).status).toBe("attended");
    expect(await left(booked)).toBe(2);

    const later = await session(0, "23:58");
    const walked = await join();
    await m.checkIn({ memberId: walked });
    await m.bookClass({ sessionId: later, memberId: walked });
    expect(await left(walked)).toBe(2);
  });

  it("lets the booking that took the last credit check in", async () => {
    const id = await session(0, "23:57");
    const one = await join();
    db.update(s.subscriptions)
      .set({ creditsTotal: 1 })
      .where(eq(s.subscriptions.memberId, one))
      .run();
    await m.bookClass({ sessionId: id, memberId: one });
    expect(await m.checkIn({ memberId: one })).toMatchObject({
      result: { title: "Welcome", notes: ["Classes left: 0"] },
    });
  });

  it("repeats at the same local time across a clock change", async () => {
    await m.scheduleClass({
      classTypeId: typeId,
      date: "2027-03-20",
      time: "18:00",
      weeks: 3,
    });
    const times = (await q.listSessions("2027-03-20", "2027-04-10")).map(
      (r) => r.startsAt,
    );
    expect(times).toEqual([
      "2027-03-20T16:00:00.000Z",
      "2027-03-27T16:00:00.000Z",
      "2027-04-03T15:00:00.000Z",
    ]);
    expect(times.map((t) => gymDate(t, "Asia/Beirut"))).toEqual([
      "2027-03-20",
      "2027-03-27",
      "2027-04-03",
    ]);
  });
});

describe("coaches and permissions", () => {
  it("turned the settings list into coaches with fixed ids", async () => {
    const coaches = await q.listCoaches();
    expect(coaches).toHaveLength(3);
    expect(coaches.map((c) => c.id).sort()).toEqual([
      2 ** 49 + 1,
      2 ** 49 + 2,
      2 ** 49 + 3,
    ]);
  });

  it("keeps setup and scheduling for owners", async () => {
    expect(await m.saveCoach({ name: "Sam" }, desk)).toHaveProperty("error");
    expect(
      await m.scheduleClass(
        { classTypeId: typeId, date: today, time: "10:00" },
        desk,
      ),
    ).toHaveProperty("error");
  });

  it("applies the same rules to what a desk syncs", async () => {
    const id = await session(6);
    const one = await join();
    await m.bookClass({ sessionId: id, memberId: one });
    const actor = { userId: 7, gymId: 1, role: "desk" as const };
    const at = new Date().toISOString();
    const push = (entity: string, row: Record<string, unknown>) =>
      policy.applyClientChanges(
        db,
        [
          {
            entity,
            entityId: row.id,
            op: "upsert",
            updatedAt: at,
            payload: row,
          },
        ],
        actor,
      );
    const [second] = await push("bookings", {
      ...booking(id, one),
      id: 888_001,
    });
    expect(second.status).toBe("rejected");
    for (const [entity, table] of [
      ["coaches", s.coaches],
      ["class_types", s.classTypes],
      ["class_sessions", s.classSessions],
    ] as const) {
      const row = db.select().from(table).all()[0];
      const [result] = await push(entity, { ...row, updatedAt: at });
      expect(result.status).toBe("rejected");
    }
  });
});
