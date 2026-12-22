import { and, eq, inArray, sql } from "drizzle-orm";
import type { AppDb } from "@/db";
import { getLocalDb } from "@/db/local";
import { syncOutbox, syncState } from "@/db/schema";
import { currentGymId, isDeskCloud, isHostedProcess } from "./context";
import { logChange } from "./sync-log";
import { withoutDeviceFields } from "./device-fields";
import { qAll, qGet, qRun } from "./exec";
import { withTransaction } from "./transaction";

function nowIso() {
  return new Date().toISOString();
}

/** Call inside the transaction that wrote the row, with its handle. */
export async function enqueueOutbox(
  db: AppDb,
  entity: string,
  entityId: number,
  payload: unknown,
  op: "upsert" | "delete" = "upsert",
) {
  const gymId = currentGymId();
  // The hosted app has no outbox: its writes go straight into the change log.
  if (isHostedProcess()) return logChange(db, gymId, entity, entityId);
  if (!(await isDeskCloud())) return;
  await qRun(
    db.insert(syncOutbox).values({
      gymId,
      entity,
      entityId,
      op,
      payload: JSON.stringify(
        withoutDeviceFields(entity, payload as Record<string, unknown>),
      ),
      createdAt: nowIso(),
      attempts: 0,
    }),
  );
  const state = await qGet(
    db.select().from(syncState).where(eq(syncState.gymId, gymId)),
  );
  if (state) {
    await qRun(
      db
        .update(syncState)
        .set({ status: "pending", lastError: null })
        .where(eq(syncState.gymId, gymId)),
    );
  }
}

export async function pendingOutboxCount() {
  const db = getLocalDb();
  const row = await qGet(
    db
      .select({ c: sql<number>`count(*)` })
      .from(syncOutbox)
      .where(eq(syncOutbox.gymId, currentGymId())),
  );
  return row?.c ?? 0;
}

export async function listOutbox() {
  const db = getLocalDb();
  return qAll(
    db
      .select()
      .from(syncOutbox)
      .where(eq(syncOutbox.gymId, currentGymId()))
      .orderBy(syncOutbox.id),
  );
}

export async function clearOutboxIds(ids: number[]) {
  if (!ids.length) return;
  await withTransaction(async (db) => {
    await qRun(
      db
        .delete(syncOutbox)
        .where(
          and(
            inArray(syncOutbox.id, ids),
            eq(syncOutbox.gymId, currentGymId()),
          ),
        ),
    );
  }, getLocalDb());
}

export async function markOutboxError(ids: number[], message: string) {
  if (!ids.length) return;
  await withTransaction(async (db) => {
    await qRun(
      db
        .update(syncOutbox)
        .set({ attempts: sql`${syncOutbox.attempts} + 1`, lastError: message })
        .where(inArray(syncOutbox.id, ids)),
    );
  }, getLocalDb());
}
