import {
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
  type ScryptOptions,
} from "node:crypto";

export const MIN_PASSWORD_LENGTH = 8;
/** The account older releases created on their own, with a public password. */
export const OLD_DEFAULT_OWNER = {
  email: "owner@springclub.local",
  password: "forge-admin",
};

/** Stored for users who never signed in on this device. It never verifies. */
export const UNUSABLE_PASSWORD = "!";

const N = 32768;
const R = 8;
const P = 1;
const KEY_LENGTH = 32;
const MAX_MEMORY = 64 * 1024 * 1024;

function derive(password: string, salt: Buffer, options: ScryptOptions) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, {
    N,
    r: R,
    p: P,
    maxmem: MAX_MEMORY,
  });
  return ["scrypt", N, R, P, salt.toString("base64"), key.toString("base64")].join(
    "$",
  );
}

/**
 * Checks a stored hash. `legacyInput` is what older releases fed to one SHA-256
 * pass; a match against it should be re-hashed by the caller.
 */
export async function checkPassword(
  password: string,
  stored: string,
  legacyInput: string,
): Promise<{ ok: boolean; needsRehash: boolean }> {
  if (stored.startsWith("scrypt$")) {
    const [, n, r, p, salt, expected] = stored.split("$");
    const key = await derive(password, Buffer.from(salt ?? "", "base64"), {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: MAX_MEMORY,
    });
    return {
      ok: safeEqual(key.toString("base64"), expected ?? ""),
      needsRehash: false,
    };
  }
  const legacy = createHash("sha256").update(legacyInput).digest("hex");
  const ok = safeEqual(legacy, stored);
  return { ok, needsRehash: ok };
}

export const legacyAdminInput = (password: string) => `forge:${password}`;

export const legacyUserInput = (email: string, password: string) =>
  `spring-club:${email.toLowerCase()}:${password}`;
