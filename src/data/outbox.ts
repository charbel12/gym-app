import { and, eq, sql } from "drizzle-orm";
import { getLocalDb } from "@/db/local";
import { syncOutbox, syncState } from "@/db/schema";
import { currentGymId, isDeskCloud } from "./context";
import { withoutDeviceFields } from "./device-fields";
import { qAll, qGet, qRun } from "./exec";

function nowIso() {
  return new Date().toISOString();
}

export async function enqueueOutbox(
  entity: string,
  entityId: number,
  payload: unknown,
  op: "upsert" | "delete" = "upsert",
) {
  if (!(await isDeskCloud())) return;
  const db = getLocalDb();
  const gymId = currentGymId();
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
      .where(eq(syncOutbox.gymId, currentGymId())),
  );
}

export async function clearOutboxIds(ids: number[]) {
  if (!ids.length) return;
  const db = getLocalDb();
  for (const id of ids) {
    await qRun(
      db
        .delete(syncOutbox)
        .where(and(eq(syncOutbox.id, id), eq(syncOutbox.gymId, currentGymId()))),
    );
  }
}

export async function markOutboxError(ids: number[], message: string) {
  const db = getLocalDb();
  for (const id of ids) {
    const row = await qGet(
      db.select().from(syncOutbox).where(eq(syncOutbox.id, id)),
    );
    if (!row) continue;
    await qRun(
      db
        .update(syncOutbox)
        .set({
          attempts: row.attempts + 1,
          lastError: message,
        })
        .where(eq(syncOutbox.id, id)),
    );
  }
}
