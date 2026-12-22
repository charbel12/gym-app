import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb } from "./helpers/db";
import { addDays } from "@/lib/dates";
import { looksLikeCode, newCheckInCode } from "@/lib/check-in-code";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let m: typeof import("@/data/mutations");
let q: typeof import("@/data/queries");
let s: typeof import("@/db/schema");
let db: import("@/db").AppDb;
let today: string;
let monthly: number;
let pack: number;
let next = 0;

beforeAll(async () => {
  ctx = await createTestDb();
  m = await import("@/data/mutations");
  q = await import("@/data/queries");
  s = await import("@/db/schema");
  db = await (await import("@/db")).getOperationalDb();
  today = await q.getToday();
  await m.createPlan({ name: "Monthly", durationDays: 30, price: "50" });
  await m.createPlan({
    name: "Pack",
    durationDays: 60,
    price: "80",
    classCredits: "2",
  });
  const plans = await q.listPlans();
  monthly = plans.find((p) => p.name === "Monthly")!.id;
  pack = plans.find((p) => p.name === "Pack")!.id;
});
afterAll(() => {
  vi.useRealTimers();
  ctx.cleanup();
});

async function join(planId?: number) {
  const result = await m.createMember({
    fullName: `Visitor ${++next}`,
    planId,
  });
  if (!("memberId" in result)) throw new Error(result.error);
  return (await q.getMember(result.memberId))!;
}
const setSub = (
  memberId: number,
  values: Partial<typeof import("@/db/schema").subscriptions.$inferInsert>,
) =>
  db
    .update(s.subscriptions)
    .set(values)
    .where(eq(s.subscriptions.memberId, memberId))
    .run();

async function scan(input: Parameters<typeof m.checkIn>[0]) {
  const answer = await m.checkIn(input);
  if (!("result" in answer)) throw new Error(JSON.stringify(answer));
  return answer.result!;
}
const visits = (memberId: number) =>
  db
    .select()
    .from(s.checkIns)
    .where(eq(s.checkIns.memberId, memberId))
    .all();

/** Run something as if hours later, past the repeat window. */
async function later<T>(hours: number, work: () => Promise<T>) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.now() + hours * 3_600_000));
  try {
    return await work();
  } finally {
    vi.useRealTimers();
  }
}

describe("check-in", () => {
  it("admits by code, typed in any case, and by name", async () => {
    const one = await join(monthly);
    expect(looksLikeCode(one.checkInCode!)).toBe(true);
    const answer = await scan({ value: one.checkInCode!.toLowerCase() });
    expect(answer).toMatchObject({ tone: "green", title: "Welcome" });
    const two = await join(monthly);
    expect((await scan({ value: two.fullName })).memberId).toBe(two.id);
    expect(await m.checkIn({ value: "Nobody here" })).toHaveProperty("error");
    expect(await m.checkIn({ value: "Visitor" })).toHaveProperty("choices");
  });

  it("warns on the last day and refuses once expired", async () => {
    const one = await join(monthly);
    setSub(one.id, { endDate: today });
    expect(await scan({ memberId: one.id })).toMatchObject({
      tone: "amber",
      notes: ["Expires today"],
    });
    const two = await join(monthly);
    setSub(two.id, { endDate: addDays(today, -1) });
    const refused = await scan({ memberId: two.id });
    expect(refused).toMatchObject({ tone: "red", title: "Expired" });
    expect(refused.renew).not.toBeNull();
    expect(visits(two.id)).toHaveLength(0);
  });

  it("refuses a frozen subscription and no plan", async () => {
    const one = await join(monthly);
    setSub(one.id, { status: "frozen", frozenAt: today });
    expect((await scan({ memberId: one.id })).title).toBe("Frozen");
    expect((await scan({ memberId: (await join()).id })).title).toBe("No plan");
  });

  it("uses one credit a visit, not for a repeat, and runs out", async () => {
    const one = await join(pack);
    expect((await scan({ memberId: one.id })).notes).toContain(
      "Classes left: 1",
    );
    expect((await scan({ memberId: one.id })).tone).toBe("repeat");
    expect(visits(one.id)).toHaveLength(1);
    await later(3, () => scan({ memberId: one.id }));
    expect((await later(6, () => scan({ memberId: one.id }))).title).toBe(
      "No classes left",
    );

    const subs = await q.getMemberSubscriptions([one.id]);
    await m.renewSubscription({ subscriptionId: subs[0].id });
    const after = await q.getMemberSubscriptions([one.id]);
    expect((await q.getCreditsLeft(after)).get(subs[0].id)).toBe(2);
  });

  it("lets staff override with a reason, using no credit and logging it", async () => {
    const one = await join(pack);
    setSub(one.id, { endDate: addDays(today, -1) });
    const answer = await scan({ memberId: one.id, reason: "Paying tomorrow" });
    expect(answer.title).toBe("Welcome");
    expect(visits(one.id)).toMatchObject([
      { result: "override", creditUsed: false, reason: "Paying tomorrow" },
    ]);
    const { rows } = await q.listActivity({ action: "checkin.override" });
    expect(rows).toHaveLength(1);
  });

  it("stops accepting a replaced code", async () => {
    const one = await join(monthly);
    await m.replaceCheckInCode(one.id);
    const fresh = (await q.getMember(one.id))!.checkInCode!;
    expect(fresh).not.toBe(one.checkInCode);
    expect(await m.checkIn({ value: one.checkInCode! })).toHaveProperty(
      "error",
    );
    expect((await scan({ value: fresh })).memberId).toBe(one.id);
  });

  it("makes codes without lookalike characters", () => {
    for (let i = 0; i < 200; i++) {
      expect(newCheckInCode()).toMatch(/^[A-HJKMNP-Z2-9]{10}$/);
    }
  });
});
