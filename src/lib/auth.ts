import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";

const COOKIE = "forge_admin_session";

export function getAdminPassword() {
  return process.env.FORGE_ADMIN_PASSWORD || "forge-admin";
}

function hashPassword(password: string) {
  return createHash("sha256").update(`forge:${password}`).digest("hex");
}

export function verifyPassword(password: string) {
  const expected = Buffer.from(hashPassword(getAdminPassword()));
  const actual = Buffer.from(hashPassword(password));
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

function cookieSecure() {
  // Desktop Electron serves over http://127.0.0.1 — Secure cookies would never stick.
  if (process.env.SPRING_CLUB_DESKTOP === "1") return false;
  return process.env.NODE_ENV === "production";
}

export async function createSession() {
  const jar = await cookies();
  jar.set(COOKIE, hashPassword(getAdminPassword()), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: cookieSecure(),
  });
}

export async function clearSession() {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export async function isAuthenticated() {
  const jar = await cookies();
  const value = jar.get(COOKIE)?.value;
  if (!value) return false;
  const expected = hashPassword(getAdminPassword());
  try {
    const a = Buffer.from(value);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
