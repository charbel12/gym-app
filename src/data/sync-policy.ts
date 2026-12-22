import { createHash } from "node:crypto";
import { and, eq, sql, getTableColumns, type Column, ne } from "drizzle-orm";
import { z } from "zod";
import type { AppDb } from "@/db";
import {
  charges,
  payments,
  refundItems,
  refunds,
  saleItems,
  sales,
  settings,
  users,
  bookings,
} from "@/db/schema";
import {
  OLD_DEFAULT_OWNER,
  UNUSABLE_PASSWORD,
  legacyUserInput,
} from "@/lib/password";
import { withoutDeviceFields } from "./device-fields";
import { qGet, qRun } from "./exec";
import { DEFAULT_TIMEZONE, gymDate } from "@/lib/dates";
import {
  applyChange,
  finishBatch,
  isPermanent,
  TABLES,
  type PushResult,
  type SyncChange,
} from "./sync";
import { logChange } from "./sync-log";
import { withTransaction } from "./transaction";

export type Rejection = { entity: string; entityId: number; reason: string };

export type SyncActor = {
  userId: number;
  gymId: number;
  role: "owner" | "desk";
};

const DESK_UPSERT = new Set([
  "members",
  "subscriptions",
  "charges",
  "payments",
  "products",
  "stock_moves",
  "sales",
  "sale_items",
  "reminders",
  "refunds",
  "refund_items",
  "expenses",
  "audit_log",
  "day_closings",
  "cash_exchanges",
  "check_ins",
  "bookings",
]);
const DESK_SETTINGS = ["currency", "usdToLbpRate", "updatedAt"];

function columnSchema(column: Column) {
  const base =
    column.dataType === "boolean"
      ? z.boolean()
      : column.dataType === "number"
        ? z.int()
        : column.enumValues?.length
          ? z.enum(column.enumValues as [string, ...string[]])
          : z.string();
  return column.notNull ? base : base.nullable();
}

/** Known columns with the right types; anything else is refused. */
const SCHEMAS = new Map(
  Object.entries(TABLES).map(([entity, table]) => [
    entity,
    z.strictObject(
      Object.fromEntries(
        Object.entries(getTableColumns(table)).map(([name, column]) => [
          name,
          name === "id" ? z.int() : columnSchema(column).optional(),
        ]),
      ),
    ),
  ]),
);

const changeShape = z.object({
  entity: z.string(),
  entityId: z.int(),
  op: z.enum(["upsert", "delete"]),
  payload: z.record(z.string(), z.unknown()),
  updatedAt: z.string(),
});

/** Money records: what was recorded is never rewritten. */
const FIXED_AMOUNT: Record<string, string> = {
  payments: "amountCents",
  sales: "totalCents",
  charges: "amountCents",
  expenses: "amountCents",
};

async function soldToday(db: AppDb, saleId: number, refundedAt: string) {
  const sale = await qGet(db.select().from(sales).where(eq(sales.id, saleId)));
  if (!sale) return false;
  const row = await qGet(db.select().from(settings).limit(1));
  const zone = row?.timezone || DEFAULT_TIMEZONE;
  return gymDate(sale.soldAt, zone) === gymDate(refundedAt, zone);
}

/** A new refund, or a line of one, must be allowed and must fit. */
async function judgeRefund(
  db: AppDb,
  entity: string,
  payload: Record<string, unknown>,
  desk: boolean,
) {
  if (entity === "refunds") {
    const type = payload.sourceType as "sale" | "payment";
    const sourceId = Number(payload.sourceId);
    if (desk && type !== "sale") return "Only an owner can refund a payment";
    if (
      desk &&
      !(await soldToday(db, sourceId, String(payload.refundedAt)))
    ) {
      return "Only an owner can refund a sale from an earlier day";
    }
    const source =
      type === "sale"
        ? (await qGet(db.select().from(sales).where(eq(sales.id, sourceId))))
            ?.totalCents
        : (
            await qGet(
              db.select().from(payments).where(eq(payments.id, sourceId)),
            )
          )?.amountCents;
    const done = await qGet(
      db
        .select({ c: sql<number>`coalesce(sum(${refunds.amountCents}), 0)` })
        .from(refunds)
        .where(
          and(eq(refunds.sourceType, type), eq(refunds.sourceId, sourceId)),
        ),
    );
    if (
      source === undefined ||
      (done?.c ?? 0) + Number(payload.amountCents) > source
    ) {
      return "More would be refunded than was paid";
    }
    return null;
  }

  const refund = await qGet(
    db.select().from(refunds).where(eq(refunds.id, Number(payload.refundId))),
  );
  if (!refund || refund.sourceType !== "sale") return "Refund not found";
  if (desk && !(await soldToday(db, refund.sourceId, refund.refundedAt))) {
    return "Only an owner can refund a sale from an earlier day";
  }
  const itemId = Number(payload.saleItemId);
  const item = await qGet(
    db.select().from(saleItems).where(eq(saleItems.id, itemId)),
  );
  const done = await qGet(
    db
      .select({ c: sql<number>`coalesce(sum(${refundItems.quantity}), 0)` })
      .from(refundItems)
      .where(eq(refundItems.saleItemId, itemId)),
  );
  if (!item || (done?.c ?? 0) + Number(payload.quantity) > item.quantity) {
    return "More would be refunded than was sold";
  }
  return null;
}

async function activeBooking(db: AppDb, payload: Record<string, unknown>) {
  if (payload.status === "cancelled") return false;
  return qGet(
    db
      .select({ id: bookings.id })
      .from(bookings)
      .where(
        and(
          eq(bookings.sessionId, Number(payload.sessionId)),
          eq(bookings.memberId, Number(payload.memberId)),
          ne(bookings.status, "cancelled"),
        ),
      ),
  );
}

type Verdict = { apply: SyncChange } | { reject: string } | { skip: true };

async function judge(
  db: AppDb,
  change: z.infer<typeof changeShape>,
  actor: SyncActor,
): Promise<Verdict> {
  const { entity } = change;
  const schema = SCHEMAS.get(entity);
  if (!schema) return { reject: "Unknown kind of record" };
  if (change.op === "delete") return { reject: "Deleting is not allowed" };

  const parsed = schema.safeParse(withoutDeviceFields(entity, change.payload));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      reject: `Invalid data: ${issue?.path.join(".") || "record"} ${issue?.message}`,
    };
  }
  let payload = parsed.data as Record<string, unknown>;
  // A device with a fast clock must not win every later conflict.
  if (Date.parse(String(payload.updatedAt ?? "")) > Date.now()) {
    payload.updatedAt = new Date().toISOString();
  }
  if (payload.id !== change.entityId) return { reject: "Record id mismatch" };
  const desk = actor.role !== "owner";

  if (entity === "users") {
    const existing = await qGet(
      db.select().from(users).where(eq(users.id, change.entityId)),
    );
    if (desk && (!existing || existing.id !== actor.userId)) {
      return { reject: "Desk accounts can only change their own password" };
    }
    const sent = Date.parse(String(payload.updatedAt ?? ""));
    if (Number.isNaN(sent)) return { reject: "Invalid data: updatedAt" };
    // A date in the future would block every later password reset.
    const at = new Date(Math.min(sent, Date.now())).toISOString();
    payload.updatedAt = at;
    if (existing) {
      const stored = Date.parse(existing.updatedAt);
      // An equal time is a desk echoing back the row it was given.
      if (Date.parse(at) === stored) return { skip: true };
      if (Date.parse(at) < stored) {
        return { reject: "A newer change to this account already exists" };
      }
    }
    if (desk) {
      payload = {
        ...existing,
        passwordHash: payload.passwordHash,
        updatedAt: payload.updatedAt,
      };
    }
    const passwordHash = String(
      payload.passwordHash ?? existing?.passwordHash ?? UNUSABLE_PASSWORD,
    );
    const role = payload.role ?? existing?.role ?? "desk";
    // The server counts session versions itself, so old sessions always end.
    const sessionVersion = existing
      ? existing.sessionVersion +
        (passwordHash !== existing.passwordHash || role !== existing.role
          ? 1
          : 0)
      : Number(payload.sessionVersion ?? 0);
    const full = { ...existing, ...payload, passwordHash, role, sessionVersion };
    delete (full as Record<string, unknown>).localLoginAt;
    const published = createHash("sha256")
      .update(legacyUserInput(OLD_DEFAULT_OWNER.email, OLD_DEFAULT_OWNER.password))
      .digest("hex");
    if (passwordHash === published) {
      return { reject: "The old default password is not accepted" };
    }
    payload = full;
  } else if (desk && entity === "settings") {
    payload = Object.fromEntries(
      Object.entries(payload).filter(
        ([key]) => key === "id" || DESK_SETTINGS.includes(key),
      ),
    );
    const table = TABLES.settings;
    const existing = await qGet(
      db.select().from(table).where(eq(table.id, change.entityId)),
    );
    if (!existing) return { reject: "Only an owner can add settings" };
  } else if (desk && !DESK_UPSERT.has(entity)) {
    return { reject: "Only an owner can change this" };
  } else {
    const table = TABLES[entity as keyof typeof TABLES];
    const existing = (await qGet(
      db.select().from(table).where(eq(table.id, change.entityId)),
    )) as Record<string, unknown> | undefined;
    const amount = FIXED_AMOUNT[entity];
    if (entity === "audit_log") {
      if (existing) return { skip: true };
      // Who did it comes from the sign-in, not from what was sent.
      const who = await qGet(
        db.select().from(users).where(eq(users.id, actor.userId)),
      );
      payload.actorEmail = who?.email ?? "Unknown";
      payload.actorRole = actor.role;
    } else if (entity === "refunds" || entity === "refund_items") {
      if (existing) return { skip: true };
      const problem = await judgeRefund(db, entity, payload, desk);
      if (problem) return { reject: problem };
    } else if (entity === "cash_exchanges" || entity === "check_ins") {
      if (existing) return { skip: true };
    } else if (entity === "day_closings" && desk && existing) {
      // The first count of a day stands until an owner reopens it.
      if (payload.updatedAt === existing.updatedAt) return { skip: true };
      if (!existing.reopenedAt) {
        return { reject: "This day was already closed" };
      }
    } else if (entity === "bookings" && !existing) {
      // Two desks may book the same person offline; the first one stands.
      if (await activeBooking(db, payload)) {
        return { reject: "This member is already booked on that class" };
      }
    } else if (entity === "members") {
      // A device that does not know the card code must not erase it.
      payload.checkInCode ||= existing?.checkInCode ?? null;
    } else if (existing && amount) {
      if (amount in payload && payload[amount] !== existing[amount]) {
        return { reject: "Amounts already recorded cannot be changed" };
      }
      if (
        desk &&
        entity === "expenses" &&
        payload.updatedAt !== existing.updatedAt
      ) {
        return { reject: "Only an owner can change an expense" };
      }
    }
  }

  return {
    apply: { ...change, entity: entity as SyncChange["entity"], payload },
  };
}

/** Send the server's version of a refused row back on the next pull. */
async function resend(
  db: AppDb,
  entity: string,
  entityId: number,
  gymId: number,
) {
  const table = TABLES[entity as keyof typeof TABLES];
  if (!table) return;
  const row = await qGet(db.select().from(table).where(eq(table.id, entityId)));
  if (!row) return;
  if ("gymId" in row && row.gymId !== gymId) return;
  await logChange(db, gymId, entity, entityId);
}

/**
 * A desk that has not been updated sends a payment without its charge; without
 * one the member would seem to be in credit.
 */
async function chargeOldPayment(db: AppDb, id: number, gymId: number) {
  const paid = await qGet(db.select().from(payments).where(eq(payments.id, id)));
  if (!paid || paid.tenderedCurrency) return;
  const chargeId = 2 ** 49 + paid.id;
  await qRun(
    db
      .insert(charges)
      .values({
        id: chargeId,
        gymId,
        memberId: paid.memberId,
        subscriptionId: paid.subscriptionId,
        amountCents: paid.amountCents,
        note: paid.note,
        chargedAt: paid.paidAt,
        createdAt: paid.createdAt,
        updatedAt: paid.createdAt,
      })
      .onConflictDoNothing(),
  );
  await logChange(db, gymId, "charges", chargeId);
}

/**
 * Apply what a signed-in desk is allowed to change, as one transaction. A
 * refused change is reported and skipped, so one bad row never blocks the rest.
 * Sending the same changes twice changes nothing the second time.
 */
export async function applyClientChanges(
  db: AppDb,
  changes: unknown[],
  actor: SyncActor,
) {
  return withTransaction(async (tx) => {
    const results: PushResult[] = [];
    const stockTouched = new Set<number>();
    let changed = false;

    for (const raw of changes) {
      const shape = changeShape.safeParse(raw);
      if (!shape.success) {
        const loose = (raw ?? {}) as Partial<SyncChange>;
        results.push({
          entity: String(loose.entity),
          entityId: Number(loose.entityId),
          status: "rejected",
          reason: "Invalid change",
        });
        continue;
      }
      const { entity, entityId } = shape.data;
      const refuse = async (reason: string) => {
        results.push({ entity, entityId, status: "rejected", reason });
        await resend(tx, entity, entityId, actor.gymId);
      };

      const verdict = await judge(tx, shape.data, actor);
      if ("reject" in verdict) {
        await refuse(verdict.reject);
        continue;
      }
      if ("skip" in verdict) {
        results.push({ entity, entityId, status: "applied" });
        continue;
      }
      try {
        const outcome = await applyChange(
          tx,
          verdict.apply,
          actor.gymId,
          stockTouched,
        );
        if (outcome !== "same") {
          await logChange(tx, actor.gymId, entity, entityId);
        }
        changed ||= outcome === "applied";
        if (entity === "payments" && outcome === "applied") {
          await chargeOldPayment(tx, entityId, actor.gymId);
        }
        results.push({
          entity,
          entityId,
          status: outcome === "stale" ? "stale" : "applied",
        });
      } catch (error) {
        if (!isPermanent(error)) throw error;
        await refuse("Conflicts with other data");
      }
    }

    await finishBatch(tx, stockTouched, actor.gymId, changed);
    return results;
  }, db);
}
