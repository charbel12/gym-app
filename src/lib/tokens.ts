import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDataDir } from "@/db/paths";
import { safeEqual } from "./password";

export const SESSION_LIFETIME_MS = 1000 * 60 * 60 * 24 * 14;

export type TokenPayload =
  | { kind: "local"; sv: number }
  | { kind: "cloud"; userId: number; gymId: number; sv: number };

const cached = globalThis as unknown as { springSecrets?: Map<string, string> };

/** The environment variable, otherwise a random secret kept in the data folder. */
export function sessionSecret() {
  // Older releases had desks copy the server's secret. A desk with a server
  // ignores it, so a PC that still holds it cannot sign the server's tokens.
  const hosted = process.env.SPRING_CLUB_HOSTED === "1";
  const fromEnv =
    hosted || !process.env.SPRING_CLUB_CLOUD_URL
      ? process.env.SPRING_CLUB_SESSION_SECRET
      : undefined;
  if (fromEnv) return fromEnv;
  if (hosted) {
    throw new Error("SPRING_CLUB_SESSION_SECRET must be set on the hosted app");
  }

  const dir = getDataDir();
  const secrets = (cached.springSecrets ??= new Map());
  const known = secrets.get(dir);
  if (known) return known;

  const file = path.join(dir, "session-secret");
  fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  try {
    fs.writeFileSync(
      /*turbopackIgnore: true*/ file,
      randomBytes(32).toString("hex"),
      { flag: "wx", mode: 0o600 },
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const secret = fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8").trim();
  if (secret.length < 32) throw new Error(`${file} is damaged; delete it`);
  secrets.set(dir, secret);
  return secret;
}

function signature(body: string) {
  return createHmac("sha256", sessionSecret()).update(body).digest("base64url");
}

export function signToken(payload: TokenPayload, now = Date.now()) {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: now + SESSION_LIFETIME_MS }),
  ).toString("base64url");
  return `${body}.${signature(body)}`;
}

export function readToken(token: string | null | undefined) {
  const [body, sig] = (token ?? "").split(".");
  if (!body || !sig || !safeEqual(sig, signature(body))) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as TokenPayload & { exp: number };
    return payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}
