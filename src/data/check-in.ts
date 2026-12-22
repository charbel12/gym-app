import { and, asc, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import type { AppDb } from "@/db";
import {
  bookings,
  checkIns,
  classSessions,
  members,
  plans,
  subscriptions,
} from "@/db/schema";
import { looksLikeCode } from "@/lib/check-in-code";
import { daysBetween, gymDayRange } from "@/lib/dates";
import { renewalEnd, subscriptionState } from "@/lib/membership";
import { creditsUsed } from "./credits";
import { currentGymId } from "./context";
import { qAll, qGet } from "./exec";

export const REPEAT_WINDOW_MS = 2 * 60 * 60 * 1000;

/** The member a typed or scanned value means; several if it is only a name. */
export async function findForCheckIn(db: AppDb, value: string) {
  const gymId = eq(members.gymId, currentGymId());
  if (looksLikeCode(value)) {
    const byCode = await qAll(
      db
        .select()
        .from(members)
        .where(and(gymId, eq(members.checkInCode, value.toUpperCase()))),
    );
    if (byCode.length) return byCode;
  }
  const pattern = `%${value.replace(/[\\%_]/g, "\\$&")}%`;
  return qAll(
    db
      .select()
      .from(members)
      .where(
        and(
          gymId,
          sql`(${members.fullName} like ${pattern} escape '\\' or ${members.phone} like ${pattern} escape '\\')`,
        ),
      )
      .limit(8),
  );
}

/** This member's places in today's classes, earliest first. */
export async function bookingsToday(
  db: AppDb,
  memberId: number,
  today: string,
  timezone: string,
) {
  const { start, end } = gymDayRange(today, timezone);
  return qAll(
    db
      .select({
        id: bookings.id,
        status: bookings.status,
        subscriptionId: bookings.subscriptionId,
      })
      .from(bookings)
      .innerJoin(classSessions, eq(bookings.sessionId, classSessions.id))
      .where(
        and(
          eq(bookings.memberId, memberId),
          inArray(bookings.status, ["booked", "attended"]),
          isNull(classSessions.cancelledAt),
          gte(classSessions.startsAt, start),
          lt(classSessions.startsAt, end),
        ),
      )
      .orderBy(asc(classSessions.startsAt)),
  );
}

/**
 * Whether this member may enter today, and on which subscription. A booking
 * for today has already paid, even if it took the last credit.
 */
export async function judgeEntry(
  db: AppDb,
  member: typeof members.$inferSelect,
  today: string,
  paidFor: number | null = null,
) {
  const subs = await qAll(
    db
      .select({
        id: subscriptions.id,
        status: subscriptions.status,
        startDate: subscriptions.startDate,
        endDate: subscriptions.endDate,
        frozenAt: subscriptions.frozenAt,
        creditsTotal: subscriptions.creditsTotal,
        planName: plans.name,
        priceCents: plans.priceCents,
        durationDays: plans.durationDays,
      })
      .from(subscriptions)
      .innerJoin(plans, eq(subscriptions.planId, plans.id))
      .where(eq(subscriptions.memberId, member.id))
      .orderBy(desc(subscriptions.endDate)),
  );
  const used = await creditsUsed(
    db,
    subs.filter((s) => s.creditsTotal !== null).map((s) => s.id),
  );
  const left = (s: (typeof subs)[number]) =>
    s.creditsTotal === null ? null : s.creditsTotal - (used.get(s.id) ?? 0);
  const valid = subs.filter(
    (s) => subscriptionState(s, today) === "active" && s.startDate <= today,
  );
  // Unlimited first, so that a class pack is not used up needlessly.
  const chosen =
    valid.find((s) => s.id === paidFor) ??
    valid.find((s) => s.creditsTotal === null) ??
    valid.filter((s) => left(s)! > 0).at(-1);

  const latest = subs.find((s) => s.status !== "cancelled");
  const refusal =
    member.status === "paused"
      ? "Paused"
      : chosen
        ? null
        : valid.length
          ? "No classes left"
          : subs.some((s) => s.status === "frozen")
            ? "Frozen"
            : latest && latest.endDate < today
              ? "Expired"
              : "No plan";

  return {
    subscription: chosen ?? null,
    refusal,
    daysLeft: chosen ? daysBetween(today, chosen.endDate) : null,
    creditsLeft: chosen ? left(chosen) : null,
    renew:
      latest && latest.status !== "frozen"
        ? {
            subscriptionId: latest.id,
            planName: latest.planName,
            priceCents: latest.priceCents,
            newEndDate: renewalEnd(latest, latest.durationDays, today),
          }
        : null,
  };
}

export async function recentCheckIn(db: AppDb, memberId: number, now: number) {
  return qGet(
    db
      .select()
      .from(checkIns)
      .where(
        and(
          eq(checkIns.memberId, memberId),
          gte(
            checkIns.checkedInAt,
            new Date(now - REPEAT_WINDOW_MS).toISOString(),
          ),
        ),
      )
      .limit(1),
  );
}
