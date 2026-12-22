import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb } from "./helpers/db";
import { addDays, gymDayRange } from "@/lib/dates";
import { memberState, subscriptionState } from "@/lib/membership";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let m: typeof import("@/data/mutations");
let q: typeof import("@/data/queries");
let s: typeof import("@/db/schema");
let db: import("@/db").AppDb;
let today: string;
let next = 0;

beforeAll(async () => {
  ctx = await createTestDb();
  m = await import("@/data/mutations");
  q = await import("@/data/queries");
  s = await import("@/db/schema");
  db = await (await import("@/db")).getOperationalDb();
  today = await q.getToday();
});
afterAll(() => ctx.cleanup());
afterEach(() => vi.useRealTimers());

async function makePlan() {
  const name = `Plan ${++next}`;
  await m.createPlan({ name, durationDays: 30, price: "50" });
  return (await q.listPlans()).find((p) => p.name === name)!;
}

async function makeMember(planId?: number) {
  const result = await m.createMember({ fullName: `Member ${++next}`, planId });
  if (!("memberId" in result)) throw new Error(result.error);
  return result.memberId;
}

async function makeProduct(quantity: number, lowStockThreshold?: number) {
  const sku = `SKU-${++next}`;
  await m.createProduct({
    name: sku,
    sku,
    price: "2",
    quantity,
    lowStockThreshold,
  });
  return (await product(sku))!;
}

async function product(sku: string) {
  return (await q.listAllProducts()).find((p) => p.sku === sku);
}

async function firstSubscription(memberId: number) {
  return (await q.getMemberDetail(memberId))!.subscriptions[0];
}

function setSubscription(
  id: number,
  values: Partial<typeof s.subscriptions.$inferInsert>,
) {
  db.update(s.subscriptions).set(values).where(eq(s.subscriptions.id, id)).run();
}

const count = (table: string) =>
  db.get<{ n: number }>(sql.raw(`SELECT count(*) AS n FROM ${table}`)).n;

describe("expiry", () => {
  it("treats a subscription past its end date as expired everywhere", async () => {
    const before = (await q.getDashboard()).activeMembers;
    const memberId = await makeMember((await makePlan()).id);
    const sub = await firstSubscription(memberId);

    setSubscription(sub.id, { endDate: today });
    expect((await q.getDashboard()).activeMembers).toBe(before + 1);

    setSubscription(sub.id, { endDate: addDays(today, -1) });
    const dashboard = await q.getDashboard();
    expect(dashboard.activeMembers).toBe(before);
    expect(dashboard.expiring.map((e) => e.id)).not.toContain(sub.id);
    const stale = await firstSubscription(memberId);
    expect(subscriptionState(stale, today)).toBe("expired");
    expect(memberState({ status: "active" }, [stale], today)).toBe("expired");
  });

  it("agrees between the SQL condition and the function", async () => {
    const memberId = await makeMember((await makePlan()).id);
    const sub = await firstSubscription(memberId);
    for (const status of [
      "active",
      "expired",
      "frozen",
      "cancelled",
    ] as const) {
      for (const offset of [-1, 0, 1]) {
        setSubscription(sub.id, { status, endDate: addDays(today, offset) });
        const state = subscriptionState(await firstSubscription(memberId), today);
        for (const candidate of [
          "active",
          "frozen",
          "expired",
          "cancelled",
        ] as const) {
          const matches = db
            .select({ id: s.subscriptions.id })
            .from(s.subscriptions)
            .where(q.stateCondition(candidate, today))
            .all()
            .some((row) => row.id === sub.id);
          expect(matches, `${status} ${offset} ${candidate}`).toBe(
            state === candidate,
          );
        }
      }
    }
    setSubscription(sub.id, { status: "cancelled" });
  });
});

describe("freezing", () => {
  it("unfreezing returns the frozen days", async () => {
    const memberId = await makeMember((await makePlan()).id);
    const sub = await firstSubscription(memberId);
    await m.freezeSubscription({ subscriptionId: sub.id, freeze: true });
    setSubscription(sub.id, { frozenAt: addDays(today, -10) });
    await m.freezeSubscription({ subscriptionId: sub.id, freeze: false });
    expect((await firstSubscription(memberId)).endDate).toBe(
      addDays(sub.endDate, 10),
    );
  });

  it("renewing while frozen keeps the frozen days", async () => {
    const memberId = await makeMember((await makePlan()).id);
    const sub = await firstSubscription(memberId);
    await m.freezeSubscription({ subscriptionId: sub.id, freeze: true });
    setSubscription(sub.id, { frozenAt: addDays(today, -10) });
    await m.renewSubscription({ subscriptionId: sub.id });
    expect((await firstSubscription(memberId)).endDate).toBe(
      addDays(sub.endDate, 40),
    );
  });

  it("refuses to freeze an ended subscription", async () => {
    const memberId = await makeMember((await makePlan()).id);
    const sub = await firstSubscription(memberId);
    setSubscription(sub.id, { endDate: addDays(today, -1) });
    const result = await m.freezeSubscription({
      subscriptionId: sub.id,
      freeze: true,
    });
    expect(result).toHaveProperty("error");
  });
});

describe("all or nothing", () => {
  it("a failure in the middle of a sale leaves no rows", async () => {
    const first = await makeProduct(5);
    const second = await makeProduct(5);
    db.run(
      sql.raw(`CREATE TRIGGER fail_sale BEFORE INSERT ON stock_moves
        WHEN new.product_id = ${second.id}
        BEGIN SELECT RAISE(ABORT, 'forced'); END`),
    );
    const tables = ["sales", "sale_items", "stock_moves", "sync_outbox"];
    const before = tables.map(count);
    await expect(
      m.completeSale({
        items: [
          { productId: first.id, quantity: 1 },
          { productId: second.id, quantity: 1 },
        ],
      }),
    ).rejects.toThrow();
    db.run(sql.raw("DROP TRIGGER fail_sale"));
    expect(tables.map(count)).toEqual(before);
    expect((await product(first.sku))!.quantityOnHand).toBe(5);
  });

  it("two sales submitted together never oversell", async () => {
    const item = await makeProduct(5);
    const sale = () =>
      m.completeSale({ items: [{ productId: item.id, quantity: 3 }] });
    const results = await Promise.all([sale(), sale()]);
    expect(results.filter((r) => "ok" in r)).toHaveLength(1);
    expect((await product(item.sku))!.quantityOnHand).toBe(2);
  });

  it("createMember with a bad plan saves nothing", async () => {
    const before = count("members");
    const result = await m.createMember({ fullName: "Nobody", planId: 999999 });
    expect(result).toEqual({ error: "Plan not found" });
    expect(count("members")).toBe(before);
  });
});

describe("input", () => {
  it("rejects negative quantities", async () => {
    const item = await makeProduct(5);
    const result = await m.completeSale({
      items: [{ productId: item.id, quantity: -3 }],
    });
    expect(result).toHaveProperty("error");
    expect((await product(item.sku))!.quantityOnHand).toBe(5);
  });

  it("adds up a repeated product before checking stock", async () => {
    const item = await makeProduct(5);
    const line = { productId: item.id, quantity: 3 };
    const result = await m.completeSale({ items: [line, line] });
    expect(result).toHaveProperty("error");
    expect((await product(item.sku))!.quantityOnHand).toBe(5);
  });

  it("keeps a low stock threshold of 0", async () => {
    expect((await makeProduct(1, 0)).lowStockThreshold).toBe(0);
  });
});

describe("time", () => {
  it("stores every timestamp in UTC", async () => {
    await makeMember((await makePlan()).id);
    const rows = db.all<{ at: string }>(
      sql.raw(`SELECT created_at AS at FROM members
        UNION ALL SELECT paid_at FROM payments
        UNION ALL SELECT created_at FROM sync_outbox`),
    );
    for (const row of rows) expect(row.at).toMatch(/Z$/);
  });

  it("finds the bounds of a day, also when midnight is skipped", () => {
    expect(gymDayRange("2026-12-22", "Asia/Beirut")).toEqual({
      start: "2026-12-21T22:00:00.000Z",
      end: "2026-12-22T22:00:00.000Z",
    });
    // Clocks jump from 00:00 to 01:00 on the last Sunday of March.
    expect(gymDayRange("2027-03-28", "Asia/Beirut")).toEqual({
      start: "2027-03-27T22:00:00.000Z",
      end: "2027-03-28T21:00:00.000Z",
    });
  });

  it("counts a sale at 00:30 Beirut time on the new day", async () => {
    const item = await makeProduct(5);
    vi.useFakeTimers({ toFake: ["Date"] });
    // 00:30 on 2 January 2031 in Beirut is still 1 January in UTC.
    vi.setSystemTime(new Date("2031-01-01T22:30:00Z"));
    await m.completeSale({ items: [{ productId: item.id, quantity: 1 }] });
    expect((await q.getDashboard()).retailIncomeToday).toBe(200);
    expect((await q.getDashboard()).days.at(-1)).toMatchObject({
      date: "2031-01-02",
      retail: 200,
    });
    expect((await q.getRevenue("2031-01-02", "2031-01-02")).retailTotal).toBe(200);
    expect((await q.getRevenue("2031-01-01", "2031-01-01")).retailTotal).toBe(0);
  });
});

describe("stock from its history", () => {
  it("counts sales from both devices and ignores a copied quantity", async () => {
    const { applyChanges } = await import("@/data/sync");
    const item = await makeProduct(1);
    const ts = new Date().toISOString();
    const move = {
      id: 77,
      gymId: 1,
      productId: item.id,
      delta: -2,
      reason: "Sold on another PC",
      createdAt: "2026-12-22T10:00:00+02:00",
      updatedAt: ts,
    };
    await applyChanges(db, [
      {
        entity: "stock_moves",
        entityId: move.id,
        op: "upsert",
        updatedAt: ts,
        payload: move,
      },
      {
        entity: "products",
        entityId: item.id,
        op: "upsert",
        updatedAt: ts,
        payload: { ...item, quantityOnHand: 40, updatedAt: ts },
      },
    ]);
    expect((await product(item.sku))!.quantityOnHand).toBe(-1);
    expect(
      db.select().from(s.stockMoves).where(eq(s.stockMoves.id, move.id)).get()!
        .createdAt,
    ).toBe("2026-12-22T08:00:00.000Z");
  });
});

describe("member filters", () => {
  it("agree with the state shown for each member", async () => {
    await makeMember();
    const all = await q.listMembers(undefined, 1, "all");
    const subs = await q.getMemberSubscriptions(all.rows.map((r) => r.id));
    expect(all.total).toBeLessThanOrEqual(q.PAGE_SIZE);
    const counts = await q.countMembersByFilter();
    for (const [filter, state] of [
      ["active", "active"],
      ["frozen", "paused"],
      ["expired", "expired"],
      ["none", "none"],
    ] as const) {
      const expected = all.rows
        .filter(
          (member) =>
            memberState(
              member,
              subs.filter((sub) => sub.memberId === member.id),
              today,
            ) === state,
        )
        .map((member) => member.id);
      const found = await q.listMembers(undefined, 1, filter);
      expect(found.rows.map((member) => member.id), filter).toEqual(expected);
      expect(counts[filter], filter).toBe(expected.length);
    }
  });
});
