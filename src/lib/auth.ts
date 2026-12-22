import { cookies } from "next/headers";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getHostedDb, getOperationalDb, isHostedProcess } from "@/db";
import { settings, users } from "@/db/schema";
import { getAppMode, readSettingsRow } from "@/data/context";
import { qGet } from "@/data/exec";

const LOCAL_COOKIE = "forge_admin_session";
const CLOUD_COOKIE = "spring_cloud_session";

export type CloudSession = {
  userId: number;
  gymId: number;
  email: string;
  role: "owner" | "desk";
  exp: number;
};

export function getAdminPassword() {
  return process.env.FORGE_ADMIN_PASSWORD || "forge-admin";
}

export function hashPassword(password: string) {
  return createHash("sha256").update(`forge:${password}`).digest("hex");
}

export function hashUserPassword(email: string, password: string) {
  return createHash("sha256")
    .update(`spring-club:${email.toLowerCase()}:${password}`)
    .digest("hex");
}

export async function getLocalPasswordHash() {
  const row = await readSettingsRow();
  if (row?.adminPasswordHash) return row.adminPasswordHash;
  return hashPassword(getAdminPassword());
}

export async function verifyPassword(password: string) {
  const expected = Buffer.from(await getLocalPasswordHash());
  const actual = Buffer.from(hashPassword(password));
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

function sessionSecret() {
  return (
    process.env.SPRING_CLUB_SESSION_SECRET ||
    `spring-club:${getAdminPassword()}:session`
  );
}

function cookieSecure() {
  if (process.env.SPRING_CLUB_DESKTOP === "1") return false;
  return process.env.NODE_ENV === "production";
}

export function safeEqual(a: string, b: string) {
  try {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

export function signCloudSession(session: Omit<CloudSession, "exp">) {
  const payload: CloudSession = {
    ...session,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 14,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", sessionSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function readCloudSessionToken(token: string | undefined | null) {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", sessionSecret())
    .update(body)
    .digest("base64url");
  if (!safeEqual(sig, expected)) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as CloudSession;
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

async function findUserOn(
  db: Awaited<ReturnType<typeof getOperationalDb>>,
  email: string,
) {
  return qGet(
    db
      .select()
      .from(users)
      .where(eq(users.email, email.trim().toLowerCase())),
  );
}

async function cacheHostedUser(
  hostedUser: typeof users.$inferSelect,
) {
  const local = await getOperationalDb();
  const existing = await findUserOn(local, hostedUser.email);
  const ts = new Date().toISOString();
  if (existing) {
    await local
      .update(users)
      .set({
        passwordHash: hostedUser.passwordHash,
        role: hostedUser.role,
        gymId: hostedUser.gymId,
        updatedAt: ts,
      })
      .where(eq(users.id, existing.id))
      .run();
    if (existing.id !== hostedUser.id) {
      await local
        .update(users)
        .set({ id: hostedUser.id })
        .where(eq(users.id, existing.id))
        .run();
    }
    return;
  }
  await local
    .insert(users)
    .values({
      id: hostedUser.id,
      gymId: hostedUser.gymId,
      email: hostedUser.email,
      passwordHash: hostedUser.passwordHash,
      role: hostedUser.role,
      createdAt: hostedUser.createdAt,
      updatedAt: ts,
    })
    .run();
}

export async function verifyCloudUser(email: string, password: string) {
  const normalized = email.trim().toLowerCase();
  const hash = hashUserPassword(normalized, password);

  const tryDb = async (
    db: Awaited<ReturnType<typeof getOperationalDb>>,
  ) => {
    const user = await findUserOn(db, normalized);
    if (!user) return null;
    if (!safeEqual(user.passwordHash, hash)) return null;
    return user;
  };

  if (isHostedProcess()) {
    return tryDb(await getOperationalDb());
  }

  try {
    const hostedUser = await tryDb(await getHostedDb());
    if (hostedUser) {
      await cacheHostedUser(hostedUser);
      return hostedUser;
    }
  } catch {
    // Hosted DB unavailable — fall through to the local cache.
  }

  return tryDb(await getOperationalDb());
}

export async function createLocalSession() {
  const jar = await cookies();
  jar.set(LOCAL_COOKIE, await getLocalPasswordHash(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: cookieSecure(),
  });
}

export async function createCloudSession(session: Omit<CloudSession, "exp">) {
  const jar = await cookies();
  jar.set(CLOUD_COOKIE, signCloudSession(session), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: cookieSecure(),
  });
}

export async function createSession() {
  await createLocalSession();
}

export async function clearSession() {
  const jar = await cookies();
  jar.delete(LOCAL_COOKIE);
  jar.delete(CLOUD_COOKIE);
}

async function isLocalAuthenticated() {
  const jar = await cookies();
  const value = jar.get(LOCAL_COOKIE)?.value;
  if (!value) return false;
  return safeEqual(value, await getLocalPasswordHash());
}

export async function getCloudSession() {
  const jar = await cookies();
  return readCloudSessionToken(jar.get(CLOUD_COOKIE)?.value);
}

export async function isAuthenticated() {
  const mode = await getAppMode();
  if (mode === "cloud") {
    return Boolean(await getCloudSession());
  }
  return isLocalAuthenticated();
}

/** A fresh token for the desk to authenticate its sync requests. */
export async function getSyncToken() {
  const session = await getCloudSession();
  if (!session) return null;
  const { userId, gymId, email, role } = session;
  return signCloudSession({ userId, gymId, email, role });
}

export async function requireCloudUser() {
  const session = await getCloudSession();
  if (!session) return null;
  const db = await getOperationalDb();
  const user = await qGet(
    db
      .select()
      .from(users)
      .where(and(eq(users.id, session.userId), eq(users.gymId, session.gymId))),
  );
  return user ?? null;
}

export async function setLocalPasswordHash(passwordHash: string) {
  const db = await getOperationalDb();
  const row = await readSettingsRow();
  const ts = new Date().toISOString();
  if (row?.id) {
    await db
      .update(settings)
      .set({ adminPasswordHash: passwordHash, updatedAt: ts })
      .where(eq(settings.id, row.id))
      .run();
    return;
  }
  await db
    .insert(settings)
    .values({
      gymName: "Spring Club",
      adminPasswordHash: passwordHash,
      updatedAt: ts,
    })
    .run();
}
