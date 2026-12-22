import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "./helpers/db";
import { fullAmount, parseTendered, tenderedToUsdCents } from "@/lib/tender";

describe("tendered amounts", () => {
  it("records the exact price when the price as shown in pounds is paid", () => {
    const rate = 89_537;
    const shown = fullAmount(3333, "LBP", rate);
    expect(tenderedToUsdCents(shown, "LBP", rate, 3333)).toBe(3333);
    for (let price = 1; price < 3000; price += 7) {
      const lbp = fullAmount(price, "LBP", rate);
      expect(tenderedToUsdCents(lbp, "LBP", rate, price)).toBe(price);
    }
  });

  it("converts other amounts at the rate", () => {
    expect(tenderedToUsdCents(895_000, "LBP", 89_500, 5000)).toBe(1000);
    expect(tenderedToUsdCents(1234, "USD", 89_500, 5000)).toBe(1234);
  });

  it("reads what was typed", () => {
    expect(parseTendered("12.50", "USD")).toBe(1250);
    expect(parseTendered("1,790,000", "LBP")).toBe(1_790_000);
    for (const bad of ["", "abc", "-5", "1e3"]) {
      expect(parseTendered(bad, "USD")).toBeNull();
    }
  });
});

describe("balances", () => {
  let ctx: Awaited<ReturnType<typeof createTestDb>>;
  let m: typeof import("@/data/mutations");
  let q: typeof import("@/data/queries");
  let s: typeof import("@/db/schema");
  let db: import("@/db").AppDb;
  let planId: number;
  let next = 0;

  beforeAll(async () => {
    ctx = await createTestDb();
    m = await import("@/data/mutations");
    q = await import("@/data/queries");
    s = await import("@/db/schema");
    db = await (await import("@/db")).getOperationalDb();
    await m.createPlan({ name: "Monthly", durationDays: 30, price: "50" });
    planId = (await q.listPlans())[0].id;
  });
  afterAll(() => ctx.cleanup());

  async function join(amountPaid?: string, paidCurrency?: string) {
    const result = await m.createMember({
      fullName: `Payer ${++next}`,
      planId,
      amountPaid,
      paidCurrency,
    });
    if (!("memberId" in result)) throw new Error(result.error);
    return result.memberId;
  }
  const detail = async (id: number) => (await q.getMemberDetail(id))!;
  const balance = async (id: number) => (await detail(id)).balanceCents;
  const payments = (id: number) =>
    db.select().from(s.payments).where(eq(s.payments.memberId, id)).all();

  it("handles full, partial, zero and over payment", async () => {
    const full = await join();
    const part = await join("20");
    const none = await join("0");
    const over = await join("60");
    expect(await balance(full)).toBe(0);
    expect(await balance(part)).toBe(3000);
    expect(await balance(none)).toBe(5000);
    expect(payments(none)).toHaveLength(0);
    expect(await balance(over)).toBe(-1000);
    const owing = (await q.listMembers(undefined, undefined, "owes")).rows.map(
      (r) => r.id,
    );
    expect(owing.sort()).toEqual([part, none].sort());
    expect(await q.getTotalOwed()).toBe(8000);
  });

  it("keeps the old balance when renewing, and takes payments against it", async () => {
    const id = await join("20");
    const sub = (await detail(id)).subscriptions[0];
    await m.renewSubscription({ subscriptionId: sub.id });
    expect(await balance(id)).toBe(3000);
    await m.recordPayment({ memberId: id, amountPaid: "30" });
    expect(await balance(id)).toBe(0);
    expect(
      await m.recordPayment({ memberId: id, amountPaid: "0" }),
    ).toHaveProperty("error");
  });

  it("stores pounds with their rate, which later changes do not touch", async () => {
    await m.setUsdToLbpRate(90_000);
    const id = await join("4500000", "LBP");
    await m.setUsdToLbpRate(100_000);
    expect(payments(id)).toMatchObject([
      {
        amountCents: 5000,
        tenderedCurrency: "LBP",
        tenderedAmount: 4_500_000,
        usdToLbpRate: 90_000,
      },
    ]);
    expect(await balance(id)).toBe(0);
  });

  it("refuses an amount that is not a number", async () => {
    await expect(join("lots")).rejects.toThrow("Enter the amount paid");
  });

  it("gives payments from before charges one charge each, once", async () => {
    const { migrateSqlite } = await import("@/db/migrate");
    const sqlite = (
      db as unknown as { $client: Parameters<typeof migrateSqlite>[0] }
    ).$client;
    db.run(sql`update payments set tendered_currency = null`);
    db.delete(s.charges).run();
    const revenue = () =>
      db.get<{ n: number }>(sql`select sum(amount_cents) as n from payments`).n;
    const before = revenue();

    migrateSqlite(sqlite);
    migrateSqlite(sqlite);

    const counts = db.get<{ c: number; p: number }>(sql`select
      (select count(*) from charges) as c, (select count(*) from payments) as p`);
    expect(counts.c).toBe(counts.p);
    expect(await q.getTotalOwed()).toBe(0);
    expect(revenue()).toBe(before);
  });
});
