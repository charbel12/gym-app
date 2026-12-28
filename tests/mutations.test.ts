import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let m: typeof import("@/data/mutations");
let q: typeof import("@/data/queries");

beforeAll(async () => {
  ctx = await createTestDb();
  m = await import("@/data/mutations");
  q = await import("@/data/queries");
});
afterAll(() => ctx.cleanup());

async function makePlan(name: string, durationDays = 30, price = "79") {
  await m.createPlan({ name, durationDays, price });
  return (await q.listPlans()).find((p) => p.name === name)!;
}

async function makeProduct(sku: string, quantity: number, price = "3.50") {
  await m.createProduct({ name: sku, sku, price, quantity });
  return (await q.listAllProducts()).find((p) => p.sku === sku)!;
}

describe("members and subscriptions", () => {
  it("createMember with a plan creates one subscription and one payment", async () => {
    const plan = await makePlan("Monthly");
    const result = await m.createMember({ fullName: "Maya", planId: plan.id });
    const detail = await q.getMemberDetail(("memberId" in result ? result.memberId : 0));
    expect(detail!.subscriptions).toHaveLength(1);
    const paid = detail!.timeline.filter((e) => e.kind === "payment");
    expect(paid).toHaveLength(1);
    expect(paid[0].amountCents).toBe(7900);
    expect(detail!.balanceCents).toBe(0);
  });

  it("a backdated member keeps their start date and stays out of today's money", async () => {
    const plan = await makePlan("Backdated");
    const created = await m.createMember({
      fullName: "Rita",
      planId: plan.id,
      startDate: "2020-01-10",
      paidOnStart: true,
    });
    const detail = (await q.getMemberDetail(
      "memberId" in created ? created.memberId : 0,
    ))!;
    expect(detail.subscriptions[0].startDate).toBe("2020-01-10");
    expect(detail.subscriptions[0].endDate).toBe("2020-02-09");
    const paid = detail.timeline.find((e) => e.kind === "payment")!;
    expect(paid.at.slice(0, 10)).toBe("2020-01-10");
    expect(detail.balanceCents).toBe(0);
  });

  it("assigns a plan from an earlier date", async () => {
    const plan = await makePlan("Earlier");
    const created = await m.createMember({ fullName: "Nour" });
    const memberId = "memberId" in created ? created.memberId : 0;
    await m.assignSubscription({
      memberId,
      planId: plan.id,
      startDate: "2020-03-01",
      paidOnStart: true,
    });
    const detail = (await q.getMemberDetail(memberId!))!;
    expect(detail.subscriptions[0].startDate).toBe("2020-03-01");
    const paid = detail.timeline.find((e) => e.kind === "payment")!;
    expect(paid.at.slice(0, 10)).toBe("2020-03-01");
  });

  it("refuses a start date in the future", async () => {
    const result = await m.createMember({
      fullName: "Sam",
      startDate: "2999-01-01",
    });
    expect("error" in result).toBe(true);
  });

  it("renewing early extends from the current end date", async () => {
    const plan = await makePlan("Renewable");
    const created = await m.createMember({ fullName: "Omar", planId: plan.id });
    const memberId = "memberId" in created ? created.memberId : 0;
    const before = (await q.getMemberDetail(memberId))!.subscriptions[0];
    await m.renewSubscription({ subscriptionId: before.id });
    const after = (await q.getMemberDetail(memberId))!.subscriptions[0];
    const days =
      (Date.parse(after.endDate) - Date.parse(before.endDate)) / 86_400_000;
    expect(days).toBe(30);
  });
});

describe("sales", () => {
  it("completeSale reduces stock and stores the total", async () => {
    const product = await makeProduct("DRINK", 10);
    const result = await m.completeSale({
      items: [{ productId: product.id, quantity: 3 }],
    });
    expect(result).toMatchObject({ ok: true });
    const after = (await q.listAllProducts()).find((p) => p.id === product.id)!;
    expect(after.quantityOnHand).toBe(7);
    const today = await q.getToday();
    const revenue = await q.getRevenue(today, today);
    expect(revenue.retailTotal).toBe(1050);
  });

  it("returns an error when stock is too low", async () => {
    const product = await makeProduct("TOWEL", 1);
    const result = await m.completeSale({
      items: [{ productId: product.id, quantity: 2 }],
    });
    expect(result).toEqual({ error: "Not enough stock for TOWEL" });
  });
});
