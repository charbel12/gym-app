import { addDays, daysBetween } from "./dates";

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

/**
 * Where a renewal would end. A frozen subscription gets its unused days back
 * first, and renewing early extends from the current end date.
 */
export function renewalEnd(
  sub: { status: string; endDate: string; frozenAt?: string | null },
  durationDays: number,
  today: string,
) {
  const end =
    sub.status === "frozen" && sub.frozenAt
      ? addDays(sub.endDate, Math.max(0, daysBetween(sub.frozenAt, today)))
      : sub.endDate;
  return addDays(end > today ? end : today, durationDays);
}

/** "3 days left", for a subscription that is still valid. */
export function daysLeftLabel(endDate: string, today: string) {
  const days = daysBetween(today, endDate);
  if (days <= 0) return "Ends today";
  return `${days} day${days === 1 ? "" : "s"} left`;
}

/** The subscription a member is on now: frozen or still valid. */
export function currentSubscription<
  T extends { status: string; endDate: string },
>(subscriptions: T[], today: string) {
  return subscriptions
    .filter((s) => {
      const state = subscriptionState(s, today);
      return state === "active" || state === "frozen";
    })
    .sort((a, b) => b.endDate.localeCompare(a.endDate))[0];
}

/** What a Renew button renews: the current subscription, else the last to end. */
export function renewableSubscription<
  T extends { status: string; endDate: string },
>(subscriptions: T[], today: string) {
  return (
    currentSubscription(subscriptions, today) ??
    subscriptions
      .filter((s) => s.status !== "cancelled")
      .sort((a, b) => b.endDate.localeCompare(a.endDate))[0]
  );
}
