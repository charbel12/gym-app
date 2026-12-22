import { eq } from "drizzle-orm";
import type { AppDb } from "@/db";
import { auditLog, users } from "@/db/schema";
import { currentGymId } from "./context";
import { qGet } from "./exec";
import { newRowId } from "./ids";
import { enqueueOutbox } from "./outbox";

export type AuditActor = { email: string; role: "owner" | "desk" | "local" };

export const LOCAL_ACTOR: AuditActor = { email: "Local admin", role: "local" };

/**
 * Note who did what. Call inside the transaction that made the change, so that
 * a rolled-back change leaves no entry. Never pass passwords or tokens.
 */
export async function audit(
  db: AppDb,
  actor: AuditActor,
  action: string,
  entity: string,
  entityId: number | null,
  summary: string,
) {
  const row = await db
    .insert(auditLog)
    .values({
      id: newRowId(),
      gymId: currentGymId(),
      actorEmail: actor.email,
      actorRole: actor.role,
      action,
      entity,
      entityId,
      summary,
      createdAt: new Date().toISOString(),
    })
    .returning()
    .get();
  await enqueueOutbox(db, "audit_log", row.id, row);
}

export async function auditSignIn(db: AppDb, userId: number) {
  const user = await qGet(db.select().from(users).where(eq(users.id, userId)));
  if (!user) return;
  const actor = { email: user.email, role: user.role };
  await audit(db, actor, "sign-in", "users", userId, "Signed in");
}
