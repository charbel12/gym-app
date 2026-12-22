import { and, eq, inArray, sql } from "drizzle-orm";
import type { AppDb } from "@/db";
import { checkIns } from "@/db/schema";
import { qAll } from "./exec";

/**
 * Class credits used, per subscription. Credits left are always calculated
 * from this and never stored, so two devices cannot disagree about them.
 */
export async function creditsUsed(db: AppDb, subscriptionIds: number[]) {
  const used = new Map<number, number>();
  if (!subscriptionIds.length) return used;
  const rows = await qAll(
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
  for (const row of rows) used.set(row.id!, row.n);
  return used;
}
