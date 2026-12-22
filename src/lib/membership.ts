export type SubscriptionState = "active" | "frozen" | "expired" | "cancelled";
export type MemberState = "active" | "paused" | "expired" | "none";

/**
 * Expiry is worked out when reading, so it needs no job and works offline. A
 * subscription is valid through the whole of its end date.
 */
export function subscriptionState(
  sub: { status: string; endDate: string },
  today: string,
): SubscriptionState {
  if (sub.status === "cancelled" || sub.status === "frozen") return sub.status;
  return sub.endDate < today ? "expired" : "active";
}

/** What to show for a member. A pause set by hand wins over everything. */
export function memberState(
  member: { status: string },
  subscriptions: { status: string; endDate: string }[],
  today: string,
): MemberState {
  const states = subscriptions.map((s) => subscriptionState(s, today));
  if (member.status === "paused" || states.includes("frozen")) return "paused";
  if (states.includes("active")) return "active";
  return states.includes("expired") ? "expired" : "none";
}
