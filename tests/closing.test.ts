import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb } from "./helpers/db";
import { addDays, gymDayRange } from "@/lib/dates";
import { closingId } from "@/lib/closing";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let m: typeof import("@/data/mutations");
let q: typeof import("@/data/queries");
let s: typeof import("@/db/schema");
let policy: typeof import("@/data/sync-policy");
let db: import("@/db").AppDb;
let today: string;
let planId: number;
let productId: number;

const desk = { email: "desk@gym.test", role: "desk" as const };

beforeAll(async () => {
  ctx = await createTestDb();
  m = await import("@/data/mutations");
  q = await import("@/data/queries");
  s = await import("@/db/schema");
  policy = await import("@/data/sync-policy");
  db = await (await import("@/db")).getOperationalDb();
  today = await q.getToday();
  await m.setUsdToLbpRate(90_000);
  await m.createPlan({ name: "Monthly", durationDays: 30, price: "50" });
  planId = (await q.listPlans())[0].id;
  await m.createProduct({ name: "Water", sku: "W", price: "2", quantity: 50 });
  productId = (await q.listAllProducts())[0].id;
});
afterAll(() => {
  vi.useRealTimers();
  ctx.cleanup();
});

const sell = (paidCurrency = "USD", method = "cash") =>
  m.completeSale({
    items: [{ productId, quantity: 1 }],
    method,
    paidCurrency,
  });

const close = (
  date: string,
  countedUsd: string,
  countedLbp: string,
  note?: string,
  openingUsd = "0",
) =>
  m.closeDay({
    date,
    openingUsd,
    openingLbp: "0",
    countedUsd,
    countedLbp,
    note,
  });

describe("expected cash", () => {
  it("counts both currencies, refunds, expenses and exchanges", async () => {
    await sell();
    await sell("LBP");
    await sell("USD", "card");
    await m.createMember({ fullName: "Cash payer", planId });
    await m.addExpense({
      category: "Other",
      description: "Soap",
      amountPaid: "3",
    });
    const sale = db
      .select()
      .from(s.sales)
      .all()
      .find((r) => r.method === "cash" && r.tenderedCurrency === "USD")!;
    const item = db
      .select()
      .from(s.saleItems)
      .where(eq(s.saleItems.saleId, sale.id))
      .get()!;
    await m.refundSale({
      saleId: sale.id,
      items: [{ saleItemId: item.id, quantity: 1, restock: true }],
      reason: "Flat",
    });
    await m.exchangeCash({ fromCurrency: "LBP", amount: "90000" });

    const { day } = await q.getClosingDay(today);
    // 2 (sale) + 50 (plan) - 3 (soap) - 2 (refund) + 1 (exchange)
    expect(day.usd).toBe(4800);
    // 180,000 (sale in pounds) - 90,000 (exchange)
    expect(day.lbp).toBe(90_000);
    expect(day.other.card).toBe(200);
  });

  it("puts a sale at 00:30 in the gym's day, not the day before", async () => {
    const day = addDays(today, -5);
    const start = gymDayRange(day, "Asia/Beirut").start;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Date.parse(start) + 30 * 60_000));
    await sell();
    vi.useRealTimers();
    expect((await q.getClosingDay(day)).day.usd).toBe(200);
    expect((await q.getClosingDay(addDays(day, -1))).day.usd).toBe(0);
  });
});

describe("closing a day", () => {
  it("needs a note for a real difference, and closes once", async () => {
    const date = addDays(today, -10);
    expect(await close(date, "5", "0")).toEqual({
      error: "Add a note explaining the difference",
    });
    expect(await close(date, "1", "90000")).toEqual({ ok: true });
    expect(await close(date, "0", "0")).toHaveProperty("error");
    expect(await close(addDays(today, 1), "0", "0")).toHaveProperty("error");
  });

  it("opens with the last count, and only an owner reopens", async () => {
    const date = addDays(today, -9);
    expect((await q.getClosingDay(date)).openingUsdCents).toBe(100);
    await close(date, "1", "0", undefined, "1");
    expect(await m.reopenDay(date, desk)).toHaveProperty("error");
    expect(await m.reopenDay(date)).toEqual({ ok: true });
    expect(await close(date, "1", "0", undefined, "1")).toEqual({ ok: true });
  });

  it("marks a day changed by something recorded later", async () => {
    const date = addDays(today, -8);
    await close(date, "0", "0");
    expect((await q.getClosingDay(date)).closing!.changed).toBe(false);
    // As when an offline desk uploads late.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${date}T10:00:00.000Z`));
    await sell();
    vi.useRealTimers();
    const { closing } = await q.getClosingDay(date);
    expect(closing).toMatchObject({ changed: true, differenceUsdCents: -200 });
  });

  it("ends with one closing when a second desk closes the same day", async () => {
    const date = addDays(today, -7);
    await close(date, "0", "0");
    const row = db
      .select()
      .from(s.dayClosings)
      .where(eq(s.dayClosings.id, closingId(date)))
      .get()!;
    const later = new Date(Date.now() + 1).toISOString();
    const [result] = await policy.applyClientChanges(
      db,
      [
        {
          entity: "day_closings",
          entityId: row.id,
          op: "upsert",
          updatedAt: later,
          payload: { ...row, countedUsdCents: 999, updatedAt: later },
        },
      ],
      { userId: 1, gymId: 1, role: "desk" },
    );
    expect(result).toMatchObject({ status: "rejected" });
    const rows = db
      .select()
      .from(s.dayClosings)
      .where(eq(s.dayClosings.businessDate, date))
      .all();
    expect(rows).toEqual([row]);
  });
});

describe("stock bought when restocking", () => {
  const receive = (input: Record<string, string> = {}, delta = 6) =>
    m.adjustStock({ productId, delta, reason: "Delivery", ...input }, desk);
  const drawer = async () => (await q.getClosingDay(today)).day;
  const stock = async () => (await q.listAllProducts())[0].quantityOnHand;

  it("takes cash out of the drawer in the currency paid", async () => {
    const before = await drawer();
    expect(await receive({ amountPaid: "12.50" })).toEqual({ ok: true });
    expect(
      await receive({ amountPaid: "900000", paidCurrency: "LBP" }),
    ).toEqual({ ok: true });
    const after = await drawer();
    expect(after.usd).toBe(before.usd - 1250);
    expect(after.lbp).toBe(before.lbp - 900_000);
    expect(after.lines.filter((l) => l.kind === "Expense").at(-1)?.label).toBe(
      "Stock: Water +6: Delivery",
    );
  });

  it("leaves the drawer alone when paid by card, or with no cost", async () => {
    const before = await drawer();
    await receive({ amountPaid: "8", method: "card" });
    await receive({ amountPaid: "  " });
    const after = await drawer();
    expect([after.usd, after.lbp]).toEqual([before.usd, before.lbp]);
    expect(after.other.card).toBe(before.other.card - 800);
  });

  it("adds no stock when the cost is refused", async () => {
    const before = await stock();
    expect(await receive({ amountPaid: "abc" })).toHaveProperty("error");
    expect(await receive({ amountPaid: "0" })).toHaveProperty("error");
    expect(await receive({ amountPaid: "5" }, -1)).toHaveProperty("error");
    expect(await stock()).toBe(before);
  });
});

describe("editing a product", () => {
  const product = async () => (await q.listAllProducts())[0];
  const edit = async (changes: Record<string, string>, actor?: typeof desk) => {
    const p = await product();
    return m.editProduct(
      { productId: p.id, name: p.name, sku: p.sku, price: "2", lowStockThreshold: 5, ...changes },
      actor,
    );
  };

  it("changes the price for new sales only, and not the stock", async () => {
    await sell();
    const before = await product();
    expect(await edit({ price: "3.25", cost: "1.10" })).toEqual({ ok: true });
    const after = await product();
    expect(after).toMatchObject({ priceCents: 325, costCents: 110 });
    expect(after.quantityOnHand).toBe(before.quantityOnHand);
    const sold = await db.select().from(s.saleItems).all();
    expect(sold.every((line) => line.unitPriceCents === 200)).toBe(true);
  });

  it("is refused for a desk account or a blank price", async () => {
    expect(await edit({ price: "9" }, desk)).toHaveProperty("error");
    expect(await edit({ price: " " })).toHaveProperty("error");
    expect((await product()).priceCents).toBe(325);
  });
});
