/** Failed sign-ins per account and address, kept in memory (one server). */
const LIMIT = 5;
/** Across all addresses, because an address can be faked. */
const ACCOUNT_LIMIT = 50;
const WINDOW_MS = 15 * 60 * 1000;

const failures = new Map<string, number[]>();

export const TOO_MANY_ATTEMPTS =
  "Too many attempts. Wait a few minutes and try again.";

function recent(key: string, now: number) {
  const times = (failures.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (times.length) failures.set(key, times);
  else failures.delete(key);
  return times;
}

/**
 * Count a sign-in attempt, or refuse it. The attempt is counted before the
 * password is checked, so a burst of requests cannot slip past the limit.
 */
export function takeAttempt(
  account: string,
  headers: Headers,
  now = Date.now(),
) {
  const keys = attemptKeys(account, headers);
  if (
    recent(keys.address, now).length >= LIMIT ||
    recent(keys.account, now).length >= ACCOUNT_LIMIT
  ) {
    return false;
  }
  if (failures.size > 10_000) failures.clear();
  for (const key of [keys.address, keys.account]) {
    failures.set(key, [...recent(key, now), now]);
  }
  return true;
}

/** A successful sign-in clears the count. */
export function clearAttempts(account: string, headers: Headers) {
  const keys = attemptKeys(account, headers);
  failures.delete(keys.address);
  failures.delete(keys.account);
}

function attemptKeys(account: string, headers: Headers) {
  const name = account.trim().toLowerCase();
  // The last entry is the one added by the nearest proxy, not by the client.
  // Without a proxy it can be forged, hence the second limit per account.
  const address =
    headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
  return { address: `${name}|${address}`, account: name };
}
