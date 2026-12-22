import { inArray, sql } from "drizzle-orm";
import type { AppDb } from "@/db";
import { products, stockMoves } from "@/db/schema";
import { qRun } from "./exec";

/** Stock on hand is a cached sum of the movement history. */
export async function recalculateStock(db: AppDb, productIds: number[]) {
  if (!productIds.length) return;
  await qRun(
    db
      .update(products)
      .set({
        quantityOnHand: sql`(SELECT coalesce(sum(${stockMoves.delta}), 0) FROM ${stockMoves} WHERE ${stockMoves.productId} = ${products}.id)`,
      })
      .where(inArray(products.id, productIds)),
  );
}
