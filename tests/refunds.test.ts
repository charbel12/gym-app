import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb } from "./helpers/db";
import { addDays } from "@/lib/dates";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let m: typeof import("@/data/mutations");
let q: typeof import("@/data/queries");
let s: typeof import("@/db/schema");
let policy: typeof import("@/data/sync-policy");
let db: import("@/db").AppDb;
let today: string;
let planId: number;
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
  await m.createPlan({ name: "Monthly", durationDays: 30, price: "50" });
  planId = (await q.listPlans())[0].id;
});
afterAll(() => {
  vi.useRealTimers();
  ctx.cleanup();
});

async function sell(quantity = 3, cost?: string) {
  const sku = `R-${++next}`;
  await m.createProduct({ name: sku, sku, price: "4", quantity: 10, cost });
  const product = (await q.listAllProducts()).find((p) => p.sku === sku)!;
  const result = await m.completeSale({
    items: [{ productId: product.id, quantity }],
  });
  if (!("saleId" in result)) throw new Error(result.error);
  const item = db
    .select()
    .from(s.saleItems)
    .where(eq(s.saleItems.saleId, result.saleId))
    .get()!;
  return { saleId: result.saleId, saleItemId: item.id, productId: product.id };
}

const stock = async (id: number) =>
  (await q.listAllProducts()).find((p) => p.id === id)!.quantityOnHand;
const count = (table: string) =>
  db.get<{ n: number }>(sql.raw(`SELECT count(*) AS n FROM ${table}`)).n;
const refund = (
  sale: Awaited<ReturnType<typeof sell>>,
  quantity: number,
  restock = true,
  actor?: typeof desk,
) =>
  m.refundSale(
    {
      saleId: sale.saleId,
      items: [{ saleItemId: sale.saleItemId, quantity, restock }],
      reason: "Changed their mind",
    },
    actor,
  );

describe("sale refunds", () => {
  it("refunds in parts, up to what was sold, restocking or not", async () => {
    const sale = await sell(3);
    expect(await stock(sale.productId)).toBe(7);
    expect(await refund(sale, 1)).toEqual({ ok: true });
    expect(await stock(sale.productId)).toBe(8);
    expect(await refund(sale, 1, false)).toEqual({ ok: true });
    expect(await stock(sale.productId)).toBe(8);
    expect(await refund(sale, 2)).toHaveProperty("error");
    expect(await refund(sale, 1)).toEqual({ ok: true });
    expect(await refund(sale, 1)).toHaveProperty("error");
  });

  it("lets only one of two refunds at once through", async () => {
    const sale = await sell(2);
    const results = await Promise.all([refund(sale, 2), refund(sale, 2)]);
    expect(results.filter((r) => "ok" in r)).toHaveLength(1);
  });

  it("lets a desk account refund a sale of today only", async () => {
    const sale = await sell(1);
    db.update(s.sales)
      .set({ soldAt: `${addDays(today, -2)}T10:00:00.000Z` })
      .where(eq(s.sales.id, sale.saleId))
      .run();
    expect(await refund(sale, 1, true, desk)).toHaveProperty("error");
    expect(await refund(await sell(1), 1, true, desk)).toEqual({ ok: true });
  });

  it("leaves yesterday's totals unchanged", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${addDays(today, -1)}T10:00:00.000Z`));
    const sale = await sell(2);
    vi.useRealTimers();
    const yesterday = addDays(today, -1);
    const before = await q.getRevenue(yesterday, yesterday);
    await refund(sale, 2);
    const after = await q.getRevenue(yesterday, yesterday);
    expect([after.total, after.net]).toEqual([before.total, before.net]);
    expect((await q.getRevenue(today, today)).refundTotal).toBeGreaterThan(0);
  });

  it("counts gross profit only where the cost is known", async () => {
    const before = (await q.getRevenue(today, today)).profit;
    const known = await sell(2, "1");
    await sell(5);
    let profit = (await q.getRevenue(today, today)).profit;
    expect(profit.cents - before.cents).toBe(600);
    expect(profit.unknownItems - before.unknownItems).toBe(5);
    await refund(known, 1);
    profit = (await q.getRevenue(today, today)).profit;
    expect(profit.cents - before.cents).toBe(300);
  });
});

describe("payment refunds and expenses", () => {
  async function join() {
    const result = await m.createMember({
      fullName: `Refunded ${++next}`,
      planId,
    });
    if (!("memberId" in result)) throw new Error(result.error);
    return (await q.getMemberDetail(result.memberId))!;
  }
  const paidId = (d: Awaited<ReturnType<typeof join>>) =>
    d.timeline.find((e) => e.kind === "payment")!.paymentId!;

  it("raises the balance, or cancels the charge and subscription", async () => {
    const one = await join();
    await m.refundPayment({
      paymentId: paidId(one),
      amountPaid: "20",
      reason: "Overcharged",
    });
    expect((await q.getMemberDetail(one.member.id))!.balanceCents).toBe(2000);
    expect(
      await m.refundPayment({
        paymentId: paidId(one),
        amountPaid: "31",
        reason: "Too much",
      }),
    ).toHaveProperty("error");

    const two = await join();
    await m.refundPayment({
      paymentId: paidId(two),
      amountPaid: "50",
      reason: "Moved away",
      cancelCharge: true,
      cancelSubscription: true,
    });
    const after = (await q.getMemberDetail(two.member.id))!;
    expect(after.balanceCents).toBe(0);
    expect(after.subscriptions[0].status).toBe("cancelled");
  });

  it("does not let a desk account refund a payment", async () => {
    const one = await join();
    expect(
      await m.refundPayment(
        { paymentId: paidId(one), amountPaid: "1", reason: "No" },
        desk,
      ),
    ).toHaveProperty("error");
  });

  it("voids an expense instead of deleting it", async () => {
    await m.addExpense({
      category: "Rent",
      description: "December",
      amountPaid: "100",
    });
    const range = { from: today, to: today };
    const [row] = (await q.listExpenses(range)).rows;
    expect((await q.listExpenses(range)).total).toBe(10_000);
    expect(await m.voidExpense(row.id, desk)).toHaveProperty("error");
    await m.voidExpense(row.id);
    expect((await q.listExpenses(range)).total).toBe(0);
    expect((await q.listExpenses(range)).rows).toHaveLength(1);
  });
});

describe("activity log", () => {
  it("writes one entry per change and none for a refused one", async () => {
    const before = count("audit_log");
    await m.createPlan({ name: "Logged", durationDays: 1, price: "1" });
    await m.setUsdToLbpRate(90_000, desk);
    expect(count("audit_log")).toBe(before + 2);
    const sale = await sell(1);
    const logged = count("audit_log");
    expect(await refund(sale, 9)).toHaveProperty("error");
    expect(count("audit_log")).toBe(logged);
    const { rows } = await q.listActivity({ person: desk.email });
    expect(rows[0].summary).toContain("Exchange rate");
  });

  it("keeps passwords out of it", async () => {
    await m.createDeskUser({
      email: "new@gym.test",
      password: "very-secret-password",
    });
    const all = JSON.stringify(db.select().from(s.auditLog).all());
    expect(all).not.toContain("very-secret-password");
    expect(all).not.toContain("scrypt");
  });
});

describe("what sync accepts", () => {
  const actor = { userId: 7, gymId: 1, role: "desk" as const };
  const push = (entity: string, row: Record<string, unknown>) =>
    policy.applyClientChanges(
      db,
      [
        {
          entity,
          entityId: row.id,
          op: "upsert",
          updatedAt: String(row.updatedAt ?? row.createdAt),
          payload: row,
        },
      ],
      actor,
    );

  it("never rewrites the log, a sale's amount, or an old refund", async () => {
    const entry = db.select().from(s.auditLog).all()[0];
    await push("audit_log", { ...entry, summary: "Nothing happened" });
    expect(
      db.select().from(s.auditLog).where(eq(s.auditLog.id, entry.id)).get(),
    ).toEqual(entry);

    const sale = db.select().from(s.sales).all()[0];
    const [result] = await push("sales", {
      ...sale,
      totalCents: 1,
      updatedAt: new Date().toISOString(),
    });
    expect(result.status).toBe("rejected");
  });

  it("names the signed-in account, whatever was sent", async () => {
    const entry = db.select().from(s.auditLog).all()[0];
    await push("audit_log", { ...entry, id: 999_001, actorEmail: "boss" });
    expect(
      db.select().from(s.auditLog).where(eq(s.auditLog.id, 999_001)).get(),
    ).toMatchObject({ actorEmail: "Unknown", actorRole: "desk" });
  });

  it("refuses a desk refund of an older sale and too large a refund", async () => {
    const sale = await sell(1);
    const at = new Date().toISOString();
    const row = {
      id: 999_002,
      gymId: 1,
      sourceType: "sale",
      sourceId: sale.saleId,
      memberId: null,
      amountCents: 999_999,
      method: "cash",
      reason: "x",
      createdBy: "desk",
      refundedAt: at,
      createdAt: at,
      updatedAt: at,
    };
    expect((await push("refunds", row))[0].status).toBe("rejected");
    db.update(s.sales)
      .set({ soldAt: `${addDays(today, -3)}T10:00:00.000Z` })
      .where(eq(s.sales.id, sale.saleId))
      .run();
    expect(
      (await push("refunds", { ...row, amountCents: 400 }))[0],
    ).toMatchObject({ status: "rejected" });
  });
});
