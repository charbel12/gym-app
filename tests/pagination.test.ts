import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let m: typeof import("@/data/mutations");
let q: typeof import("@/data/queries");

beforeAll(async () => {
  ctx = await createTestDb();
  m = await import("@/data/mutations");
  q = await import("@/data/queries");
  for (let i = 1; i <= 60; i++) {
    await m.createMember({ fullName: `Member ${String(i).padStart(3, "0")}` });
  }
  await m.createMember({ fullName: "Zed 100% sure" });
  await m.createMember({ fullName: "Zed under_score", phone: "+961 70 1" });
  await m.createMember({ fullName: "Zed back\\slash" });
});
afterAll(() => ctx.cleanup());

const names = async (search: string) =>
  (await q.listMembers(search)).rows.map((row) => row.fullName);

describe("member search", () => {
  it("treats %, _ and \\ as plain characters", async () => {
    expect(await names("%")).toEqual(["Zed 100% sure"]);
    expect(await names("_")).toEqual(["Zed under_score"]);
    expect(await names("\\")).toEqual(["Zed back\\slash"]);
  });

  it("ignores case and matches phone numbers", async () => {
    expect(await names("zed UNDER")).toEqual(["Zed under_score"]);
    expect(await names("+961 70")).toEqual(["Zed under_score"]);
  });
});

describe("member pages", () => {
  it("returns the first and last page and clamps out-of-range values", async () => {
    const first = await q.listMembers(undefined, 1);
    expect(first).toMatchObject({ total: 63, page: 1 });
    expect(first.rows).toHaveLength(q.PAGE_SIZE);
    expect(first.rows[0].fullName).toBe("Member 001");
    const last = await q.listMembers(undefined, 2);
    expect(last.rows).toHaveLength(13);
    expect((await q.listMembers(undefined, 99)).page).toBe(2);
    expect((await q.listMembers(undefined, "abc")).page).toBe(1);
  });
});

describe("revenue pages", () => {
  it("keeps totals equal and lists every entry once", async () => {
    await m.createPlan({ name: "Monthly", durationDays: 30, price: "10" });
    const plan = (await q.listPlans())[0];
    await m.createProduct({ name: "Water", sku: "W", price: "1", quantity: 100 });
    const product = (await q.listAllProducts())[0];
    for (let i = 0; i < 30; i++) {
      await m.createMember({ fullName: `Payer ${i}`, planId: plan.id });
      await m.completeSale({ items: [{ productId: product.id, quantity: 1 }] });
    }
    const today = await q.getToday();
    const one = await q.getRevenue(today, today, 1);
    const two = await q.getRevenue(today, today, 2);
    expect(one.count).toBe(60);
    expect(one.total).toBe(30 * 1000 + 30 * 100);
    expect(two.total).toBe(one.total);
    const ids = [...one.entries, ...two.entries].map((entry) => entry.id);
    expect(new Set(ids).size).toBe(60);
    expect(one.entries.find((e) => e.source === "Retail")!.description).toBe(
      "Water ×1",
    );
  });
});
