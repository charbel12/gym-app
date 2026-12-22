import fs from "node:fs";
import path from "node:path";
import { gymToday } from "@/lib/dates";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb } from "./helpers/db";

/**
 * A server and two desks in one process. Each has its own database; a desk is
 * picked by swapping the cached local handle, and `fetch` calls the real route.
 */
type Db = import("@/db/local").LocalDb;
type Handles = {
  springLocalDb?: Db;
  springHosted?: { kind: "mock"; db: Db };
};

const globals = globalThis as unknown as Handles;
const desks = {} as Record<"a" | "b", { db: Db; token: string }>;
let ctx: Awaited<ReturnType<typeof createTestDb>>;
let server: Db;
let m: typeof import("@/data/mutations");
let sync: typeof import("@/data/sync");
let s: typeof import("@/db/schema");
let route: typeof import("@/app/api/cloud/sync/route");
let tokens: typeof import("@/lib/tokens");

let network: "online" | "offline" | "reply-lost" = "online";
let requests = 0;

beforeAll(async () => {
  ctx = await createTestDb({
    SPRING_CLUB_MODE: "cloud",
    SPRING_CLUB_CLOUD_URL: "http://cloud.test",
  });
  s = await import("@/db/schema");
  m = await import("@/data/mutations");
  sync = await import("@/data/sync");
  route = await import("@/app/api/cloud/sync/route");
  tokens = await import("@/lib/tokens");
  const local = await import("@/db/local");
  const hosted = await import("@/db/hosted");

  const open = (name: string) => {
    const dir = path.join(ctx.dir, name);
    fs.mkdirSync(dir);
    process.env.SPRING_CLUB_DATA_DIR = dir;
    delete globals.springLocalDb;
    return local.getLocalDb();
  };
  const first = open("desk-a");
  const second = open("desk-b");
  process.env.SPRING_CLUB_DATA_DIR = ctx.dir;
  server = await hosted.getHostedDb();

  const at = "2026-01-01T00:00:00.000Z";
  const account = (id: number, role: "owner" | "desk") => ({
    id,
    gymId: 1,
    email: `${role}@gym.test`,
    passwordHash: "!",
    role,
    createdAt: at,
    updatedAt: at,
  });
  await sync.applyChanges(
    server,
    [account(1, "owner"), account(2, "desk")].map((row) => ({
      entity: "users" as const,
      entityId: row.id,
      op: "upsert" as const,
      updatedAt: at,
      payload: row,
    })),
    1,
    { log: true },
  );

  const token = (userId: number) =>
    tokens.signToken({ kind: "cloud", userId, gymId: 1, sv: 0 });
  desks.a = { db: first, token: token(1) };
  desks.b = { db: second, token: token(1) };

  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    requests++;
    if (network === "offline") throw new TypeError("fetch failed");
    const reply = await route.POST(new Request(url, init));
    if (network === "reply-lost") throw new TypeError("fetch failed");
    return reply;
  });

  await syncDesk("a");
  await syncDesk("b");
});

afterAll(() => {
  vi.unstubAllGlobals();
  delete process.env.SPRING_CLUB_MODE;
  delete process.env.SPRING_CLUB_CLOUD_URL;
  globals.springLocalDb = desks.a.db;
  desks.b.db.$client.close();
  ctx.cleanup();
});
afterEach(() => {
  network = "online";
  vi.useRealTimers();
});

function onDesk(desk: "a" | "b") {
  globals.springLocalDb = desks[desk].db;
  return desks[desk].db;
}

async function syncDesk(desk: "a" | "b", token = desks[desk].token) {
  onDesk(desk);
  return sync.runDeskSync(token, { force: true });
}

async function addMember(desk: "a" | "b", fullName: string) {
  onDesk(desk);
  const result = await m.createMember({ fullName });
  if (!("memberId" in result)) throw new Error(result.error);
  return result.memberId;
}

const member = (db: Db, id: number) =>
  db.select().from(s.members).where(eq(s.members.id, id)).get();
const waiting = (db: Db) => db.select().from(s.syncOutbox).all().length;

/** Everything that should be the same on every device. */
function shared(db: Db) {
  const query = (sql: string) => db.$client.prepare(sql).all();
  return {
    members: query("SELECT * FROM members ORDER BY id"),
    plans: query("SELECT * FROM plans ORDER BY id"),
    subscriptions: query("SELECT * FROM subscriptions ORDER BY id"),
    payments: query("SELECT * FROM payments ORDER BY id"),
    charges: query("SELECT * FROM charges ORDER BY id"),
    products: query(
      "SELECT id, name, sku, price_cents, quantity_on_hand, active FROM products ORDER BY id",
    ),
    stockMoves: query("SELECT * FROM stock_moves ORDER BY id"),
    sales: query("SELECT * FROM sales ORDER BY id"),
    saleItems: query("SELECT * FROM sale_items ORDER BY id"),
    refunds: query("SELECT * FROM refunds ORDER BY id"),
    refundItems: query("SELECT * FROM refund_items ORDER BY id"),
    expenses: query("SELECT * FROM expenses ORDER BY id"),
    closings: query("SELECT * FROM day_closings ORDER BY id"),
    exchanges: query("SELECT * FROM cash_exchanges ORDER BY id"),
    visits: query("SELECT * FROM check_ins ORDER BY id"),
    coaches: query("SELECT * FROM coaches ORDER BY id"),
    classTypes: query("SELECT * FROM class_types ORDER BY id"),
    sessions: query("SELECT * FROM class_sessions ORDER BY id"),
    bookings: query("SELECT * FROM bookings ORDER BY id"),
    reminders: query("SELECT * FROM reminders ORDER BY id"),
  };
}

describe("pulling", () => {
  it("delivers a 10:00 edit uploaded at 12:00 to a desk already at 11:00", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T10:00:00Z"));
    const late = await addMember("b", "Written at ten, offline");

    vi.setSystemTime(new Date("2026-12-22T11:00:00Z"));
    await addMember("a", "Written at eleven");
    await syncDesk("a");

    vi.setSystemTime(new Date("2026-12-22T12:00:00Z"));
    await syncDesk("b");
    await syncDesk("a");
    expect(member(desks.a.db, late)?.fullName).toBe("Written at ten, offline");
  });

  it("reads no business tables when there is nothing new", async () => {
    await syncDesk("a");
    const { cursor } = await sync.collectChangesSince(null, 1);
    const prepare = server.$client.prepare.bind(server.$client);
    const seen: string[] = [];
    const spy = vi
      .spyOn(server.$client, "prepare")
      .mockImplementation((text: string) => {
        seen.push(text);
        return prepare(text);
      });
    const page = await sync.collectChangesSince(cursor, 1);
    spy.mockRestore();
    expect(page).toEqual({ changes: [], cursor, hasMore: false });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain("sync_log");
  });

  it("sends more than one batch and receives more than one page", async () => {
    onDesk("a");
    for (let i = 0; i < 620; i++) await addMember("a", `Bulk ${i}`);
    const before = requests;
    await syncDesk("a");
    expect(requests - before).toBeGreaterThanOrEqual(4);
    expect(waiting(desks.a.db)).toBe(0);
    await syncDesk("b");
    expect(shared(desks.b.db).members).toEqual(shared(server).members);
  });

  it("gives an older desk every row and no cursor", async () => {
    const reply = await route.POST(
      new Request("http://cloud.test/api/cloud/sync", {
        method: "POST",
        headers: { authorization: `Bearer ${desks.a.token}` },
        body: JSON.stringify({ changes: [], cursor: null }),
      }),
    );
    const body = await reply.json();
    expect(body.cursor).toBeNull();
    expect(
      body.changes.filter((c: { entity: string }) => c.entity === "members")
        .length,
    ).toBe(shared(server).members.length);
  });
});

describe("pushing", () => {
  it("a repeated push after a lost reply creates no duplicates", async () => {
    onDesk("a");
    await m.createPlan({ name: "Lost reply", durationDays: 30, price: "10" });
    const plan = desks.a.db
      .select()
      .from(s.plans)
      .where(eq(s.plans.name, "Lost reply"))
      .get()!;
    await m.createMember({ fullName: "Paid once", planId: plan.id });

    network = "reply-lost";
    await syncDesk("a");
    expect(waiting(desks.a.db)).toBeGreaterThan(0);
    const logged = server.select().from(s.syncLog).all().length;

    network = "online";
    await syncDesk("a");
    expect(waiting(desks.a.db)).toBe(0);
    expect(server.select().from(s.syncLog).all()).toHaveLength(logged);
    expect(shared(desks.a.db)).toEqual(shared(server));
  });

  it("one refused change does not stop the others", async () => {
    onDesk("a");
    await m.createPlan({ name: "Not for desks", durationDays: 30, price: "1" });
    const id = await addMember("a", "Still sent");
    const deskOnly = tokens.signToken({
      kind: "cloud",
      userId: 2,
      gymId: 1,
      sv: 0,
    });
    await syncDesk("a", deskOnly);

    expect(member(server, id)?.fullName).toBe("Still sent");
    expect(waiting(desks.a.db)).toBe(0);
    onDesk("a");
    const [rejection] = await sync.listSyncRejections();
    expect(rejection).toMatchObject({
      entity: "plans",
      reason: "Only an owner can change this",
    });
    await sync.dismissSyncRejection(rejection.id);
    expect(await sync.listSyncRejections()).toHaveLength(0);
    // The refused plan stays on this PC only.
    desks.a.db.delete(s.plans).where(eq(s.plans.id, rejection.entityId)).run();
  });

  it("takes the server's row when a slow clock made an edit look old", async () => {
    const id = await addMember("a", "Original");
    await syncDesk("a");
    await syncDesk("b");
    onDesk("a");
    await m.updateMember({ id, fullName: "From A" });
    await syncDesk("a");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2020-01-01T00:00:00Z"));
    onDesk("b");
    await m.updateMember({ id, fullName: "From B, clock years behind" });
    vi.useRealTimers();
    await syncDesk("b");
    expect(member(desks.b.db, id)?.fullName).toBe("From A");
  });

  it("waits longer after each failure unless asked to sync now", async () => {
    onDesk("a");
    network = "offline";
    await sync.runDeskSync(desks.a.token, { force: true });
    const before = requests;
    await sync.runDeskSync(desks.a.token);
    expect(requests).toBe(before);
    await sync.runDeskSync(desks.a.token, { force: true });
    expect(requests).toBe(before + 1);
  });
});

describe("charges", () => {
  it("a payment from a desk without charges gets one on the server", async () => {
    onDesk("a");
    const memberId = await addMember("a", "Old desk payer");
    await syncDesk("a");
    const at = new Date().toISOString();
    const reply = await route.POST(
      new Request("http://cloud.test/api/cloud/sync", {
        method: "POST",
        headers: { authorization: `Bearer ${desks.a.token}` },
        body: JSON.stringify({
          protocol: 2,
          cursor: null,
          changes: [
            {
              entity: "payments",
              entityId: 4242,
              op: "upsert",
              updatedAt: at,
              payload: {
                id: 4242,
                gymId: 1,
                memberId,
                subscriptionId: null,
                amountCents: 700,
                method: "cash",
                note: null,
                paidAt: at,
                createdAt: at,
                updatedAt: at,
              },
            },
          ],
        }),
      }),
    );
    expect((await reply.json()).rejected ?? []).toEqual([]);
    await syncDesk("a");
    await syncDesk("b");
    const charge = shared(server).charges.filter(
      (c) => (c as { member_id: number }).member_id === memberId,
    );
    expect(charge).toMatchObject([{ id: 2 ** 49 + 4242, amount_cents: 700 }]);
    expect(shared(desks.b.db).charges).toEqual(shared(server).charges);
  });
});

describe("refunds and expenses", () => {
  it("made on one desk reach the server and the other desk", async () => {
    onDesk("a");
    await m.createProduct({ name: "Back", sku: "BACK", price: "3", quantity: 4 });
    const product = desks.a.db.select().from(s.products).all().at(-1)!;
    const sale = await m.completeSale({
      items: [{ productId: product.id, quantity: 2 }],
    });
    if (!("saleId" in sale)) throw new Error(sale.error);
    const item = desks.a.db
      .select()
      .from(s.saleItems)
      .where(eq(s.saleItems.saleId, sale.saleId))
      .get()!;
    await m.refundSale({
      saleId: sale.saleId,
      items: [{ saleItemId: item.id, quantity: 1, restock: true }],
      reason: "Wrong size",
    });
    await m.addExpense({
      category: "Other",
      description: "Water",
      amountPaid: "2",
    });
    await syncDesk("a");
    await syncDesk("b");
    expect(desks.a.db.select().from(s.syncRejections).all()).toEqual([]);
    for (const table of ["refunds", "refundItems", "expenses"] as const) {
      expect(shared(server)[table]).toHaveLength(1);
      expect(shared(desks.b.db)[table]).toEqual(shared(server)[table]);
    }
    expect(server.select().from(s.auditLog).all().length).toBeGreaterThan(0);
  });
});

describe("closing a day on two desks", () => {
  it("ends with one closing everywhere", async () => {
    const date = gymToday("Asia/Beirut");
    const close = (desk: "a" | "b", counted: string) => {
      onDesk(desk);
      return m.closeDay({
        date,
        openingUsd: "0",
        openingLbp: "0",
        countedUsd: counted,
        countedLbp: "0",
        note: `counted on ${desk}`,
      });
    };
    expect(await close("a", "10")).toEqual({ ok: true });
    expect(await close("b", "20")).toEqual({ ok: true });
    await syncDesk("a");
    await syncDesk("b");
    await syncDesk("a");
    expect(shared(server).closings).toHaveLength(1);
    expect(shared(desks.a.db).closings).toEqual(shared(server).closings);
    expect(shared(desks.b.db).closings).toEqual(shared(server).closings);
  });
});

describe("check-in on a desk", () => {
  it("works offline and reaches the server and the other desk later", async () => {
    onDesk("a");
    const added = await m.createMember({ fullName: "Offline Visitor" });
    if (!("memberId" in added)) throw new Error(added.error);
    await m.checkIn({ memberId: added.memberId, reason: "Trial day" });
    await syncDesk("a");
    await syncDesk("b");
    expect(shared(server).visits).toHaveLength(1);
    expect(shared(desks.b.db).visits).toEqual(shared(server).visits);
  });
});

describe("classes across desks", () => {
  it("reach the other desk, with one set of coaches", async () => {
    onDesk("a");
    await m.saveClassType({ name: "Yoga", durationMinutes: 60, capacity: 8 });
    const type = desks.a.db.select().from(s.classTypes).all().at(-1)!;
    await m.scheduleClass({
      classTypeId: type.id,
      date: gymToday("Asia/Beirut"),
      time: "09:00",
    });
    await syncDesk("a");
    await syncDesk("b");
    expect(shared(desks.b.db).sessions).toEqual(shared(server).sessions);
    expect(shared(desks.b.db).classTypes).toEqual(shared(server).classTypes);
    expect(shared(server).coaches).toHaveLength(3);
    expect(shared(desks.b.db).coaches).toHaveLength(3);
  });
});

describe("reminders", () => {
  it("a desk account records one and it reaches the other desk", async () => {
    onDesk("a");
    await m.createPlan({ name: "Reminded", durationDays: 30, price: "5" });
    const plan = desks.a.db.select().from(s.plans).all().at(-1)!;
    await m.createMember({ fullName: "To remind", planId: plan.id });
    const sub = desks.a.db.select().from(s.subscriptions).all().at(-1)!;
    await syncDesk("a");

    await m.recordReminder({ subscriptionId: sub.id, createdBy: "desk@test" });
    const deskToken = tokens.signToken({
      kind: "cloud",
      userId: 2,
      gymId: 1,
      sv: 0,
    });
    await syncDesk("a", deskToken);
    expect(waiting(desks.a.db)).toBe(0);
    expect(desks.a.db.select().from(s.syncRejections).all()).toEqual([]);
    await syncDesk("b");
    expect(shared(desks.b.db).reminders).toEqual(shared(server).reminders);
    expect(shared(server).reminders).toHaveLength(1);
  });
});

describe("two desks and a server", () => {
  it("end with identical data after random edits and disconnections", async () => {
    let seed = 42;
    const random = (n: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const pick = <T>(rows: T[]) => rows[random(rows.length)];

    for (let step = 0; step < 250; step++) {
      const desk = random(2) ? "a" : "b";
      const db = onDesk(desk);
      const products = db.select().from(s.products).all();
      const plans = db.select().from(s.plans).all();
      const members = db.select().from(s.members).limit(5).all();
      switch (random(8)) {
        case 0:
          await addMember(desk, `Random ${step}`);
          break;
        case 1:
          if (members.length) {
            await m.updateMember({
              id: pick(members).id,
              fullName: `Edited ${step} on ${desk}`,
            });
          }
          break;
        case 2:
          await m.createProduct({
            name: `Item ${step}`,
            sku: `R-${step}`,
            price: "1",
            quantity: random(5),
          });
          break;
        case 3:
          if (products.length) {
            await m.completeSale({
              items: [{ productId: pick(products).id, quantity: 1 }],
            });
          }
          break;
        case 4:
          if (products.length) {
            await m.adjustStock({ productId: pick(products).id, delta: 2 });
          }
          break;
        case 5:
          if (plans.length && members.length) {
            await m.assignSubscription({
              memberId: pick(members).id,
              planId: pick(plans).id,
            });
          } else {
            await m.createPlan({
              name: `Plan ${step}`,
              durationDays: 30,
              price: "5",
            });
          }
          break;
        default:
          network = pick(["online", "online", "offline", "reply-lost"] as const);
          await syncDesk(desk);
          network = "online";
      }
    }
    for (const desk of ["a", "b", "a", "b"] as const) await syncDesk(desk);

    expect(waiting(desks.a.db)).toBe(0);
    expect(waiting(desks.b.db)).toBe(0);
    expect(shared(desks.a.db)).toEqual(shared(server));
    expect(shared(desks.b.db)).toEqual(shared(server));
    expect(shared(server).sales.length).toBeGreaterThan(5);
  }, 60_000);
});
