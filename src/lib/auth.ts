import { cache } from "react";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { getOperationalDb, isHostedProcess, type AppDb } from "@/db";
import { getHostedDb } from "@/db/hosted";
import { settings, users } from "@/db/schema";
import {
  cloudServerUrl,
  currentGymId,
  getAppMode,
  readSettingsRow,
} from "@/data/context";
import { logChange } from "@/data/sync-log";
import { newRowId } from "@/data/ids";
import { qGet, qRun } from "@/data/exec";
import { withTransaction } from "@/data/transaction";
import {
  checkPassword,
  hashPassword,
  legacyAdminInput,
  legacyUserInput,
  safeEqual,
  MIN_PASSWORD_LENGTH,
  OLD_DEFAULT_OWNER,
  UNUSABLE_PASSWORD,
} from "@/lib/password";
import { readToken, signToken } from "@/lib/tokens";

const LOCAL_COOKIE = "forge_admin_session";
const CLOUD_COOKIE = "spring_cloud_session";
/** The hosted server's token, which a desk sends when it syncs. */
const SERVER_COOKIE = "spring_server_token";
const LOGIN_TIMEOUT_MS = 8000;

export type CloudSession = {
  userId: number;
  gymId: number;
  email: string;
  role: "owner" | "desk";
};

type User = typeof users.$inferSelect;

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure:
      process.env.SPRING_CLUB_DESKTOP !== "1" &&
      process.env.NODE_ENV === "production",
  };
}

// ---- local admin password

/** An optional password from the environment, used until one is stored. */
function envAdminPassword() {
  return process.env.FORGE_ADMIN_PASSWORD || "";
}

export async function needsLocalPassword() {
  return !(await readSettingsRow())?.adminPasswordHash && !envAdminPassword();
}

export async function verifyPassword(password: string) {
  const stored = (await readSettingsRow())?.adminPasswordHash;
  if (!stored) {
    const fromEnv = envAdminPassword();
    return Boolean(fromEnv) && safeEqual(password, fromEnv);
  }
  const result = await checkPassword(
    password,
    stored,
    legacyAdminInput(password),
  );
  if (result.needsRehash) {
    await storeAdminHash(await hashPassword(password), 0);
  }
  return result.ok;
}

async function storeAdminHash(passwordHash: string, versionStep: number) {
  const row = await readSettingsRow();
  if (!row) throw new Error("Settings are missing");
  await withTransaction(async (db) => {
    await qRun(
      db
        .update(settings)
        .set({
          adminPasswordHash: passwordHash,
          sessionVersion: row.sessionVersion + versionStep,
          // Only a real change is newer than what sync may hold.
          ...(versionStep ? { updatedAt: new Date().toISOString() } : {}),
        })
        .where(eq(settings.id, row.id)),
    );
  });
}

/** A new password ends every local session. */
export async function setLocalPasswordHash(passwordHash: string) {
  await storeAdminHash(passwordHash, 1);
}

// ---- sessions

export async function createLocalSession() {
  const row = await readSettingsRow();
  const jar = await cookies();
  jar.set(
    LOCAL_COOKIE,
    signToken({ kind: "local", sv: row?.sessionVersion ?? 0 }),
    cookieOptions(),
  );
}

async function findUser(db: AppDb, userId: number, gymId: number) {
  return qGet(
    db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), eq(users.gymId, gymId))),
  );
}

export async function signUserToken(user: Pick<User, "id" | "gymId" | "sessionVersion">) {
  return signToken({
    kind: "cloud",
    userId: user.id,
    gymId: user.gymId,
    sv: user.sessionVersion,
  });
}

export async function createCloudSession(userId: number) {
  const user = await findUser(await getOperationalDb(), userId, currentGymId());
  if (!user) return;
  const jar = await cookies();
  jar.set(CLOUD_COOKIE, await signUserToken(user), cookieOptions());
}

export async function clearSession() {
  const jar = await cookies();
  jar.delete(LOCAL_COOKIE);
  jar.delete(CLOUD_COOKIE);
  jar.delete(SERVER_COOKIE);
}

/**
 * The account a token belongs to, as it is now: removed users and tokens from
 * before a password or role change are refused, and the role is the stored one.
 */
export async function readSessionUser(
  token: string | null | undefined,
  db: AppDb,
): Promise<CloudSession | null> {
  const payload = readToken(token);
  if (payload?.kind !== "cloud") return null;
  const user = await findUser(db, payload.userId, payload.gymId);
  if (!user || user.sessionVersion !== payload.sv) return null;
  return {
    userId: user.id,
    gymId: user.gymId,
    email: user.email,
    role: user.role,
  };
}

export const getCloudSession = cache(async function getCloudSession() {
  const token = (await cookies()).get(CLOUD_COOKIE)?.value;
  if (!token) return null;
  return readSessionUser(token, await getOperationalDb());
});

async function isLocalAuthenticated() {
  const payload = readToken((await cookies()).get(LOCAL_COOKIE)?.value);
  if (payload?.kind !== "local") return false;
  return payload.sv === (await readSettingsRow())?.sessionVersion;
}

export async function isAuthenticated() {
  if ((await getAppMode()) === "cloud") {
    return Boolean(await getCloudSession());
  }
  return isLocalAuthenticated();
}

/** What the desk authenticates its sync requests with. */
export async function getSyncToken() {
  return (await cookies()).get(SERVER_COOKIE)?.value ?? null;
}

// ---- cloud accounts

/** A hosted app with no accounts takes its first owner from the environment. */
async function ensureHostedOwner(db: AppDb) {
  const email = process.env.SPRING_CLUB_OWNER_EMAIL?.trim().toLowerCase();
  const password = process.env.SPRING_CLUB_OWNER_PASSWORD ?? "";
  if (!email || password.length < MIN_PASSWORD_LENGTH) return;
  const accounts = await db.select().from(users).limit(2).all();
  // The old default account cannot sign in here, so it does not count.
  if (accounts.some((u) => u.email !== OLD_DEFAULT_OWNER.email)) return;
  if (accounts.some((u) => u.email === email)) return;
  const ts = new Date().toISOString();
  const passwordHash = await hashPassword(password);
  const id = newRowId();
  await withTransaction(async (tx) => {
    await qRun(
      tx.insert(users).values({
        id,
        gymId: currentGymId(),
        email,
        passwordHash,
        role: "owner",
        createdAt: ts,
        updatedAt: ts,
      }),
    );
    await logChange(tx, currentGymId(), "users", id);
  }, db);
}

/** Spend the same time on an unknown email as on a wrong password. */
let decoy: Promise<string> | undefined;

/** `undefined` when the account does not exist here. */
async function checkUser(db: AppDb, email: string, password: string) {
  // Anyone can reach a hosted app, so the published password never works there.
  if (
    isHostedProcess() &&
    email === OLD_DEFAULT_OWNER.email &&
    password === OLD_DEFAULT_OWNER.password
  ) {
    return null;
  }
  const user = await qGet(
    db.select().from(users).where(eq(users.email, email)),
  );
  if (!user || user.passwordHash === UNUSABLE_PASSWORD) {
    decoy ??= hashPassword("decoy");
    await checkPassword(password, await decoy, "");
    return undefined;
  }
  const result = await checkPassword(
    password,
    user.passwordHash,
    legacyUserInput(email, password),
  );
  if (!result.ok) return null;
  if (result.needsRehash) {
    user.passwordHash = await hashPassword(password);
    await withTransaction(async (tx) => {
      await qRun(
        tx
          .update(users)
          .set({ passwordHash: user.passwordHash })
          .where(eq(users.id, user.id)),
      );
    }, db);
  }
  return user;
}

/** Sign-in against the database this process owns (or the mock hosted one). */
export async function verifyCloudUser(email: string, password: string) {
  const normalized = email.trim().toLowerCase();
  const own = await getOperationalDb();

  if (isHostedProcess()) {
    await ensureHostedOwner(own);
    return (await checkUser(own, normalized, password)) ?? null;
  }

  try {
    const hosted = await checkUser(await getHostedDb(), normalized, password);
    // Where the hosted database knows the account, it decides.
    if (hosted !== undefined) {
      if (hosted) await cacheServerUser(hosted, password);
      return hosted;
    }
  } catch {
    // Hosted database unavailable; use this PC's copy.
  }
  return (await checkUser(own, normalized, password)) ?? null;
}

type ServerUser = Pick<
  User,
  | "id"
  | "gymId"
  | "email"
  | "role"
  | "sessionVersion"
  | "createdAt"
  | "updatedAt"
>;

/** Keep a copy of a server account so this PC can sign it in offline. */
async function cacheServerUser(user: ServerUser, password: string) {
  const row = {
    id: user.id,
    gymId: user.gymId,
    email: user.email,
    role: user.role,
    sessionVersion: user.sessionVersion,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    passwordHash: await hashPassword(password),
    localLoginAt: new Date().toISOString(),
  };
  await withTransaction(async (db) => {
    const existing = await qGet(
      db.select().from(users).where(eq(users.email, user.email)),
    );
    if (existing) {
      await qRun(db.update(users).set(row).where(eq(users.id, existing.id)));
    } else {
      await qRun(db.insert(users).values(row));
    }
  });
}

export type DeskSignIn =
  | { ok: true; userId: number }
  | { ok: false; reason: "wrong" | "limited" };

/**
 * Sign in through the hosted app. This PC's copy is used only when the server
 * cannot be reached, and only for accounts that have signed in here before.
 */
export async function signInDesk(
  email: string,
  password: string,
): Promise<DeskSignIn> {
  const normalized = email.trim().toLowerCase();
  const jar = await cookies();
  jar.delete(SERVER_COOKIE);

  try {
    const res = await fetch(`${cloudServerUrl()}/api/cloud/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: normalized, password }),
      signal: AbortSignal.timeout(LOGIN_TIMEOUT_MS),
    });
    if (res.status === 429) return { ok: false, reason: "limited" };
    if (res.status >= 400 && res.status < 500) {
      return { ok: false, reason: "wrong" };
    }
    if (!res.ok) throw new Error(`Server error ${res.status}`);
    const body = (await res.json()) as { token: string; user: ServerUser };
    await cacheServerUser(body.user, password);
    jar.set(SERVER_COOKIE, body.token, cookieOptions());
    return { ok: true, userId: body.user.id };
  } catch {
    const db = await getOperationalDb();
    const user = await checkUser(db, normalized, password);
    if (!user?.localLoginAt) return { ok: false, reason: "wrong" };
    return { ok: true, userId: user.id };
  }
}
