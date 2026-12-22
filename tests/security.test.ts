import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let db: ReturnType<typeof import("@/db/local").getLocalDb>;
let schema: typeof import("@/db/schema");
let syncRoute: typeof import("@/app/api/cloud/sync/route");
let loginRoute: typeof import("@/app/api/cloud/login/route");
let auth: typeof import("@/lib/auth");

const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const T0 = "2026-01-01T00:00:00.000Z";
const later = () => new Date().toISOString();

beforeAll(async () => {
  // A hosted app: the routes read and write the hosted database.
  ctx = await createTestDb({
    SPRING_CLUB_HOSTED: "1",
    SPRING_CLUB_SESSION_SECRET: "test-secret-test-secret-test-secret",
  });
  schema = await import("@/db/schema");
  db = await (await import("@/db/hosted")).getHostedDb();
  syncRoute = await import("@/app/api/cloud/sync/route");
  loginRoute = await import("@/app/api/cloud/login/route");
  auth = await import("@/lib/auth");

  const account = (id: number, email: string, role: "owner" | "desk") => ({
    id,
    gymId: 1,
    email,
    // The format older releases stored.
    passwordHash: sha(`spring-club:${email}:old-pass`),
    role,
    createdAt: T0,
    updatedAt: T0,
  });
  db.insert(schema.users)
    .values([account(1, "owner@gym.test", "owner"), account(2, "desk@gym.test", "desk")])
    .run();
  db.insert(schema.plans)
    .values({ id: 10, name: "Monthly", durationDays: 30, priceCents: 5000, createdAt: T0, updatedAt: T0 })
    .run();
});
afterAll(() => {
  delete process.env.SPRING_CLUB_HOSTED;
  delete process.env.SPRING_CLUB_SESSION_SECRET;
  ctx.cleanup();
});

async function login(email: string, password: string) {
  const res = await loginRoute.POST(
    new Request("http://cloud/api/cloud/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  );
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) };
}

async function sync(token: string, changes: unknown[] = []) {
  const res = await syncRoute.POST(
    new Request("http://cloud/api/cloud/sync", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ changes, cursor: null }),
    }),
  );
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) };
}

const upsert = (entity: string, payload: Record<string, unknown>) => ({
  entity,
  entityId: payload.id,
  op: "upsert",
  updatedAt: payload.updatedAt ?? later(),
  payload,
});

const user = (id: number) =>
  db.select().from(schema.users).where(eq(schema.users.id, id)).get()!;

describe("passwords", () => {
  it("accepts an old hash once and upgrades it", async () => {
    expect((await login("desk@gym.test", "old-pass")).status).toBe(200);
    expect(user(2).passwordHash).toMatch(/^scrypt\$32768\$8\$1\$/);
    expect((await login("desk@gym.test", "old-pass")).status).toBe(200);
  });

  it("gives one answer for a wrong password and an unknown email", async () => {
    const wrong = await login("owner@gym.test", "nope");
    const unknown = await login("who@gym.test", "nope");
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it("limits repeated failures", async () => {
    for (let i = 0; i < 5; i++) await login("guess@gym.test", "nope");
    expect((await login("guess@gym.test", "nope")).status).toBe(429);
  });
});

describe("sync permissions", () => {
  it("never sends password hashes or device settings", async () => {
    const session = await login("owner@gym.test", "old-pass");
    const pulled = await sync(session.body.token);
    expect(pulled.status).toBe(200);
    for (const text of [session.text, pulled.text]) {
      expect(text).not.toContain("passwordHash");
      expect(text).not.toContain("adminPasswordHash");
      expect(text).not.toContain("scrypt$");
    }
  });

  it("refuses what a desk may not change and applies the rest", async () => {
    const { token } = (await login("desk@gym.test", "old-pass")).body;
    const settingsRow = db.select().from(schema.settings).get()!;
    const before = user(2);
    const result = await sync(token, [
      upsert("users", { ...before, role: "owner", updatedAt: later() }),
      upsert("users", { ...user(1), passwordHash: "x", updatedAt: later() }),
      upsert("plans", { id: 10, priceCents: 1, updatedAt: later() }),
      upsert("gyms", { id: 1, name: "Taken", mode: "cloud", createdAt: T0 }),
      { entity: "members", entityId: 5, op: "delete", payload: { id: 5 }, updatedAt: later() },
      upsert("members", { id: 6, fullName: 7, updatedAt: later() }),
      upsert("settings", {
        id: settingsRow.id,
        gymName: "Taken",
        usdToLbpRate: 90000,
        mode: "local",
        adminPasswordHash: "x",
        updatedAt: later(),
      }),
      upsert("members", {
        id: 77,
        gymId: 1,
        fullName: "Accepted",
        status: "active",
        createdAt: later(),
        updatedAt: later(),
      }),
    ]);

    expect(result.body.rejected.map((r: { entity: string }) => r.entity)).toEqual(
      ["users", "plans", "gyms", "members", "members"],
    );
    // The desk's own row is accepted, but only its password could change.
    expect(user(2).role).toBe("desk");
    expect(user(1).passwordHash).not.toBe("x");
    expect(db.select().from(schema.plans).get()!.priceCents).toBe(5000);
    const after = db.select().from(schema.settings).get()!;
    expect(after).toMatchObject({
      gymName: settingsRow.gymName,
      usdToLbpRate: 90000,
      mode: settingsRow.mode,
      adminPasswordHash: null,
    });
    expect(db.select().from(schema.members).get()!.fullName).toBe("Accepted");
  });

  it("ends old sessions after a password change", async () => {
    const owner = (await login("owner@gym.test", "old-pass")).body.token;
    const desk = (await login("desk@gym.test", "old-pass")).body.token;
    const { hashPassword } = await import("@/lib/password");
    await sync(owner, [
      upsert("users", {
        ...user(2),
        passwordHash: await hashPassword("new-password"),
        updatedAt: later(),
      }),
    ]);
    expect((await sync(desk)).status).toBe(401);
    expect(await auth.readSessionUser(desk, db)).toBeNull();
    expect((await login("desk@gym.test", "new-password")).status).toBe(200);
  });

  it("cannot be blocked from resets by a date in the future", async () => {
    const { token } = (await login("desk@gym.test", "new-password")).body;
    await sync(token, [
      upsert("users", { ...user(2), updatedAt: "9999-01-01T00:00:00.000Z" }),
    ]);
    expect(Date.parse(user(2).updatedAt)).toBeLessThanOrEqual(Date.now());
  });

  it("never accepts the published default password", async () => {
    const { token } = (await login("owner@gym.test", "old-pass")).body;
    const result = await sync(token, [
      upsert("users", {
        id: 99,
        gymId: 1,
        email: "owner@springclub.local",
        passwordHash: sha("spring-club:owner@springclub.local:forge-admin"),
        role: "owner",
        createdAt: T0,
        updatedAt: later(),
      }),
    ]);
    expect(result.body.rejected).toHaveLength(1);
    expect((await login("owner@springclub.local", "forge-admin")).status).toBe(401);
  });

  it("limits a burst of guesses, even from forged addresses", async () => {
    const { takeAttempt } = await import("@/lib/rate-limit");
    const from = (ip: number) => new Headers({ "x-forwarded-for": `10.0.0.${ip}` });
    const allowed = Array.from({ length: 80 }, (_, i) =>
      takeAttempt("burst@gym.test", from(i)),
    ).filter(Boolean);
    expect(allowed).toHaveLength(50);
  });

  it("uses the stored role and refuses removed users", async () => {
    const { token } = (await login("owner@gym.test", "old-pass")).body;
    db.update(schema.users).set({ role: "desk" }).where(eq(schema.users.id, 1)).run();
    expect((await auth.readSessionUser(token, db))?.role).toBe("desk");
    db.delete(schema.users).where(eq(schema.users.id, 1)).run();
    expect((await sync(token)).status).toBe(401);
  });
});
