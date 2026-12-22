import type { AppDb } from "@/db";
import { syncLog } from "@/db/schema";
import { qRun } from "./exec";

/**
 * Number a change on the server, inside the transaction that made it. Desks
 * pull "everything after number N", so a change uploaded late is not missed.
 */
export async function logChange(
  db: AppDb,
  gymId: number,
  entity: string,
  entityId: number,
) {
  await qRun(
    db
      .insert(syncLog)
      .values({ gymId, entity, entityId, createdAt: new Date().toISOString() }),
  );
}
