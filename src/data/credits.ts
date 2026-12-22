import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { AppDb } from "@/db";
import { bookings, checkIns, classSessions } from "@/db/schema";
import { qAll } from "./exec";

/**
 * Class credits used, per subscription. Credits left are always calculated
 * from this and never stored, so two devices cannot disagree about them.
 */
export async function creditsUsed(db: AppDb, subscriptionIds: number[]) {
  const used = new Map<number, number>();
  if (!subscriptionIds.length) return used;
  const visits = await qAll(
    db
      .select({ id: checkIns.subscriptionId, n: sql<number>`count(*)` })
      .from(checkIns)
      .where(
        and(
          inArray(checkIns.subscriptionId, subscriptionIds),
          eq(checkIns.creditUsed, true),
        ),
      )
      .groupBy(checkIns.subscriptionId),
  );
  const booked = await qAll(
    db
      .select({ id: bookings.subscriptionId, n: sql<number>`count(*)` })
      .from(bookings)
      .innerJoin(classSessions, eq(bookings.sessionId, classSessions.id))
      .where(
        and(
          inArray(bookings.subscriptionId, subscriptionIds),
          eq(bookings.creditUsed, true),
          // A cancelled class returns every credit, whenever it was booked.
          isNull(classSessions.cancelledAt),
        ),
      )
      .groupBy(bookings.subscriptionId),
  );
  for (const row of [...visits, ...booked]) {
    used.set(row.id!, (used.get(row.id!) ?? 0) + row.n);
  }
  return used;
}
