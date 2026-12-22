import { and, desc, eq, gt, inArray } from "drizzle-orm";
import type { AppDb } from "@/db";
import { getHosted, getHostedDb, getHostedKind } from "@/db/hosted";
import { getLocalDb } from "@/db/local";
import { isHostedProcess } from "@/db";
import {
  gyms,
  members,
  payments,
  plans,
  products,
  saleItems,
  sales,
  settings,
  stockMoves,
  subscriptions,
  syncLog,
  syncOutbox,
  syncRejections,
  syncState,
  users,
  type BusinessTable,
  reminders,
  charges,
  refunds,
  refundItems,
  expenses,
  auditLog,
  dayClosings,
  cashExchanges,
  checkIns,
  coaches,
  classTypes,
  classSessions,
  bookings,
} from "@/db/schema";
import {
  cloudServerUrl,
  currentGymId,
  isCloudMode,
  isDeskCloud,
} from "./context";
import { withoutDeviceFields } from "./device-fields";
import { recalculateStock } from "./stock";
import { withTransaction } from "./transaction";
import { toUtc } from "@/db/timestamps";
import type { Rejection } from "./sync-policy";
import { UNUSABLE_PASSWORD } from "@/lib/password";
import { qAll, qGet, qRun } from "./exec";
import { logChange } from "./sync-log";
import {
  enqueueOutbox,
  listOutbox,
  markOutboxError,
  pendingOutboxCount,
} from "./outbox";

type Outcome = "applied" | "same" | "stale";

/** A row the database will never accept, as opposed to a passing failure. */
export function isPermanent(error: unknown) {
  const text = `${error} ${(error as Error)?.cause ?? ""}`;
  return /outside gym|constraint/i.test(text);
}

export type SyncChange = {
  entity: BusinessTable | "gyms";
  entityId: number;
  op: "upsert" | "delete";
  payload: Record<string, unknown>;
  updatedAt: string;
};

export type SyncStatusView = {
  mode: "local" | "cloud";
  state: "local" | "synced" | "pending" | "error" | "offline" | "idle";
  pendingCount: number;
  lastSyncAt: string | null;
  lastError: string | null;
  hostedKind: "turso" | "mock";
  fallback: boolean;
  message: string;
};

export const TABLES = {
  gyms,
  settings,
  users,
  members,
  plans,
  subscriptions,
  charges,
  payments,
  products,
  stock_moves: stockMoves,
  sales,
  sale_items: saleItems,
  refunds,
  refund_items: refundItems,
  expenses,
  reminders,
  audit_log: auditLog,
  day_closings: dayClosings,
  cash_exchanges: cashExchanges,
  check_ins: checkIns,
  coaches,
  class_types: classTypes,
  class_sessions: classSessions,
  bookings,
} as const;

function tableFor(entity: string) {
  return TABLES[entity as keyof typeof TABLES];
}

function rowUpdatedAt(row: Record<string, unknown>) {
  return String(row.updatedAt || row.updated_at || row.createdAt || row.created_at || "");
}

function payloadGymId(
  entity: string,
  payload: Record<string, unknown>,
  entityId: number,
) {
  if (entity === "gyms") {
    return Number(payload.id ?? entityId);
  }
  return Number(payload.gymId ?? payload.gym_id ?? 0);
}

function bindChangeToGym(change: SyncChange, gymId: number): SyncChange {
  const payload = { ...change.payload };
  const incoming = payloadGymId(change.entity, payload, change.entityId);
  if (incoming && incoming !== gymId) {
    throw new Error(`Sync change is outside gym ${gymId}`);
  }
  if (change.entity === "gyms") {
    if (change.entityId !== gymId) {
      throw new Error(`Sync change is outside gym ${gymId}`);
    }
    payload.id = gymId;
  } else {
    payload.gymId = gymId;
    delete payload.gym_id;
  }
  return { ...change, payload };
}

async function upsertRow(
  db: Awaited<ReturnType<typeof getHostedDb>>,
  entity: string,
  payload: Record<string, unknown>,
  gymId: number,
  /** A desk taking the server's rows, whatever its own clock says. */
  follow: boolean,
): Promise<Outcome> {
  const table = tableFor(entity);
  if (!table) return "same";
  const id = Number(payload.id);
  if (!id) return "same";
  const existing = await qGet(
    db.select().from(table).where(eq(table.id, id)),
  );
  const incomingAt = rowUpdatedAt(payload);
  // The activity log is only ever added to.
  if (existing && entity === "audit_log") return "same";
  if (existing) {
    const existingGym = payloadGymId(
      entity,
      existing as Record<string, unknown>,
      id,
    );
    if (existingGym && existingGym !== gymId) {
      throw new Error(`Sync change is outside gym ${gymId}`);
    }
    const currentAt = rowUpdatedAt(existing as Record<string, unknown>);
    if (!follow && currentAt && incomingAt && currentAt > incomingAt) {
      return "stale";
    }
    const rest = { ...payload };
    delete rest.id;
    delete rest.gym_id;
    const stored = existing as Record<string, unknown>;
    if (
      entity === "users" &&
      follow &&
      cloudServerUrl() &&
      rest.sessionVersion !== undefined &&
      rest.sessionVersion !== stored.sessionVersion
    ) {
      rest.passwordHash = UNUSABLE_PASSWORD;
      rest.localLoginAt = null;
    }
    if (Object.entries(rest).every(([key, value]) => stored[key] === value)) {
      return "same";
    }
    await qRun(db.update(table).set(rest as never).where(eq(table.id, id)));
    return "applied";
  }
  const insertPayload = { ...payload };
  delete insertPayload.gym_id;
  if (entity === "users") {
    insertPayload.passwordHash ||= UNUSABLE_PASSWORD;
    // A desk may hold this email under another id; the incoming row wins.
    const sameEmail = await qGet(
      db
        .select()
        .from(users)
        .where(
          and(
            eq(users.gymId, gymId),
            eq(users.email, String(insertPayload.email)),
          ),
        ),
    );
    if (sameEmail && follow) {
      await qRun(db.delete(users).where(eq(users.id, sameEmail.id)));
    }
  }
  await qRun(db.insert(table).values(insertPayload as never));
  return "applied";
}

/**
 * Apply one change inside a transaction. `stockTouched` collects the products to
 * recalculate afterwards.
 */
export async function applyChange(
  tx: AppDb,
  raw: SyncChange,
  gymId: number,
  stockTouched: Set<number>,
  follow = false,
): Promise<Outcome> {
  const change = bindChangeToGym(raw, gymId);
  if (change.entity === "products") stockTouched.add(change.entityId);
  if (change.entity === "stock_moves" && change.payload.productId) {
    stockTouched.add(Number(change.payload.productId));
  }
  if (change.op === "delete") {
    const table = tableFor(change.entity);
    if (!table) return "same";
    const existing = await qGet(
      tx.select().from(table).where(eq(table.id, change.entityId)),
    );
    if (!existing) return "same";
    const existingGym = payloadGymId(
      change.entity,
      existing as Record<string, unknown>,
      change.entityId,
    );
    if (existingGym && existingGym !== gymId) {
      throw new Error(`Sync change is outside gym ${gymId}`);
    }
    await qRun(tx.delete(table).where(eq(table.id, change.entityId)));
    return "applied";
  }
  const payload = withoutDeviceFields(change.entity, change.payload);
  // An older desk may still send local time with an offset.
  for (const key of Object.keys(payload)) {
    if (key.endsWith("At")) payload[key] = toUtc(payload[key]);
  }
  // Stock is worked out from the movements, never taken from another copy.
  if (change.entity === "products") delete payload.quantityOnHand;
  return upsertRow(tx, change.entity, payload, gymId, follow);
}

/** Recalculate stock after a batch, and number the products on a server. */
export async function finishBatch(
  tx: AppDb,
  stockTouched: Set<number>,
  gymId: number,
  log: boolean,
) {
  await recalculateStock(tx, [...stockTouched]);
  if (!log) return;
  for (const id of stockTouched) await logChange(tx, gymId, "products", id);
}

export async function applyChanges(
  db: AppDb,
  changes: SyncChange[],
  gymId = currentGymId(),
  /** Set when `db` is the server's, so desks can pull what changed. */
  { log = false } = {},
) {
  return withTransaction(async (tx) => {
    let changed = 0;
    const stockTouched = new Set<number>();
    for (const change of changes) {
      const outcome = await applyChange(tx, change, gymId, stockTouched);
      if (outcome === "applied") changed++;
      // A stale sender is sent the newer row again.
      if (log && outcome !== "same") {
        await logChange(tx, gymId, change.entity, change.entityId);
      }
    }
    await finishBatch(tx, stockTouched, gymId, log && changed > 0);
    return changed;
  }, db);
}

/** What may leave the server: no device settings and no password hashes. */
function publicPayload(entity: string, row: Record<string, unknown>) {
  const payload = withoutDeviceFields(entity, row);
  delete payload.passwordHash;
  return payload;
}

const PULL_PAGE = 500;
const PUSH_BATCH = 200;

/** `seq:123`. Anything else, such as an older timestamp, means from the start. */
function sequenceOf(cursor: string | null) {
  const match = cursor?.match(/^seq:(\d+)$/);
  return match ? Number(match[1]) : 0;
}

/** One page of rows changed after the cursor, parents before children. */
export async function collectChangesSince(
  cursor: string | null,
  gymId = currentGymId(),
) {
  const db = await getHostedDb();
  const after = sequenceOf(cursor);
  const entries = await qAll(
    db
      .select()
      .from(syncLog)
      .where(and(eq(syncLog.gymId, gymId), gt(syncLog.seq, after)))
      .orderBy(syncLog.seq)
      .limit(PULL_PAGE),
  );

  const wanted = new Map<string, Set<number>>();
  for (const entry of entries) {
    const ids = wanted.get(entry.entity) ?? new Set<number>();
    wanted.set(entry.entity, ids.add(entry.entityId));
  }

  const changes: SyncChange[] = [];
  for (const entity of Object.keys(TABLES) as (keyof typeof TABLES)[]) {
    const ids = wanted.get(entity);
    if (!ids) continue;
    const table = TABLES[entity];
    const rows = await qAll(
      db
        .select()
        .from(table)
        .where(
          and(
            inArray(table.id, [...ids]),
            "gymId" in table ? eq(table.gymId, gymId) : eq(table.id, gymId),
          ),
        )
        .orderBy(table.id),
    );
    for (const row of rows as Record<string, unknown>[]) {
      changes.push({
        entity,
        entityId: Number(row.id),
        op: "upsert",
        payload: publicPayload(entity, row),
        updatedAt: rowUpdatedAt(row),
      });
    }
  }

  return {
    changes,
    cursor: `seq:${entries.at(-1)?.seq ?? after}`,
    hasMore: entries.length === PULL_PAGE,
  };
}

export async function pushChangesToHosted(
  changes: SyncChange[],
  gymId = currentGymId(),
) {
  const db = await getHostedDb();
  await applyChanges(db, changes, gymId, { log: true });
}

const SYNC_TIMEOUT_MS = 10_000;
export const SIGN_IN_AGAIN = "Sign in again to sync.";

export type PushResult = {
  entity: string;
  entityId: number;
  status: "applied" | "stale" | "rejected";
  reason?: string;
};

type SyncReply = {
  changes: SyncChange[];
  cursor: string | null;
  hasMore?: boolean;
  rejected?: Rejection[];
};

async function remoteSync(
  base: string,
  changes: SyncChange[],
  cursor: string | null,
  token: string,
) {
  const res = await fetch(`${base}/api/cloud/sync`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ protocol: 2, changes, cursor }),
    signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
  });
  if (res.status === 401) throw new Error(SIGN_IN_AGAIN);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Sync failed (${res.status})`);
  }
  return (await res.json()) as SyncReply;
}

export async function snapshotLocalToOutbox() {
  const gymId = currentGymId();
  await withTransaction(async (db) => {
    for (const entity of Object.keys(TABLES) as (keyof typeof TABLES)[]) {
      // Accounts of a gym with a server are made there, never copied up to it.
      if (entity === "users" && cloudServerUrl()) continue;
      const table = TABLES[entity];
      const rows = await qAll(
        entity === "gyms"
          ? db.select().from(gyms).where(eq(gyms.id, gymId))
          : db.select().from(table).where(eq((table as typeof members).gymId, gymId)),
      );
      for (const row of rows as { id: number }[]) {
        await enqueueOutbox(db, entity, row.id, row);
      }
    }
  }, getLocalDb());
}

async function writeSyncState(
  patch: Partial<{
    pullCursor: string | null;
    lastSyncAt: string | null;
    lastError: string | null;
    status: "idle" | "synced" | "pending" | "error" | "offline";
    hostedKind: "turso" | "mock";
  }>,
) {
  const gymId = currentGymId();
  await withTransaction(async (db) => {
    const existing = await qGet(
      db.select().from(syncState).where(eq(syncState.gymId, gymId)),
    );
    if (existing) {
      await qRun(
        db.update(syncState).set(patch).where(eq(syncState.gymId, gymId)),
      );
    } else {
      await qRun(
        db.insert(syncState).values({
          gymId,
          status: patch.status ?? "idle",
          hostedKind: patch.hostedKind ?? getHostedKind(),
          pullCursor: patch.pullCursor ?? null,
          lastSyncAt: patch.lastSyncAt ?? null,
          lastError: patch.lastError ?? null,
        }),
      );
    }
  }, getLocalDb());
}

function rejectionMessage(rejected: Rejection[]) {
  if (!rejected.length) return null;
  const reasons = [...new Set(rejected.map((r) => r.reason))].join("; ");
  return `The server refused ${rejected.length} change${rejected.length === 1 ? "" : "s"}: ${reasons}`;
}

const rowKey = (entity: string, entityId: number) => `${entity}:${entityId}`;

/**
 * Several edits to one row become the latest one, at the place of the first, so
 * a parent still goes before its children.
 */
function collapse(outbox: Awaited<ReturnType<typeof listOutbox>>) {
  const byRow = new Map<string, { ids: number[]; change: SyncChange }>();
  for (const row of outbox) {
    const key = rowKey(row.entity, row.entityId);
    const entry = byRow.get(key);
    const change: SyncChange = {
      entity: row.entity as SyncChange["entity"],
      entityId: row.entityId,
      op: row.op,
      payload: withoutDeviceFields(
        row.entity,
        JSON.parse(row.payload) as Record<string, unknown>,
      ),
      updatedAt: row.createdAt,
    };
    if (entry) {
      entry.ids.push(row.id);
      entry.change = change;
    } else {
      byRow.set(key, { ids: [row.id], change });
    }
  }
  return [...byRow.values()];
}

const ORDER = Object.keys(TABLES);

/**
 * Save a server reply in one transaction: forget what was sent, apply the rows
 * and remember the place. Rows whose parent has not arrived yet are returned.
 */
async function saveReply(
  reply: SyncReply,
  sentIds: number[],
  held: SyncChange[],
  last: boolean,
) {
  const gymId = currentGymId();
  return withTransaction(async (db) => {
    const rejected = [...(reply.rejected ?? [])];
    if (sentIds.length) {
      await qRun(
        db.delete(syncOutbox).where(inArray(syncOutbox.id, sentIds)),
      );
    }

    // A row changed here and not yet sent keeps its local version for now.
    const unsent = new Set(
      (await qAll(db.select().from(syncOutbox))).map((r) =>
        rowKey(r.entity, r.entityId),
      ),
    );
    const incoming = [...held, ...reply.changes]
      .filter((c) => !unsent.has(rowKey(c.entity, c.entityId)))
      .sort((a, b) => ORDER.indexOf(a.entity) - ORDER.indexOf(b.entity));

    let applied = 0;
    const waiting: SyncChange[] = [];
    const stockTouched = new Set<number>();
    for (const change of incoming) {
      try {
        const outcome = await applyChange(db, change, gymId, stockTouched, true);
        if (outcome === "applied") applied++;
      } catch (error) {
        if (!isPermanent(error)) throw error;
        if (last) {
          rejected.push({
            entity: change.entity,
            entityId: change.entityId,
            reason: "Could not be saved on this PC",
          });
        } else {
          waiting.push(change);
        }
      }
    }
    await finishBatch(db, stockTouched, gymId, false);

    for (const item of rejected) {
      const same = and(
        eq(syncRejections.gymId, gymId),
        eq(syncRejections.entity, item.entity),
        eq(syncRejections.entityId, item.entityId),
      );
      await qRun(db.delete(syncRejections).where(same));
      await qRun(
        db
          .insert(syncRejections)
          .values({ ...item, gymId, createdAt: new Date().toISOString() }),
      );
    }

    // Do not move past a row that could not be applied yet.
    if (!waiting.length) {
      await qRun(
        db
          .update(syncState)
          .set({ pullCursor: reply.cursor })
          .where(eq(syncState.gymId, gymId)),
      );
    }
    return { applied, waiting, rejected };
  }, getLocalDb());
}

let activeRun: Promise<DeskSyncResult> | null = null;
/** Grows whenever a sync changes local rows, so open pages know to reload. */
let revision = 0;

const RETRY_MINUTES = [1, 2, 5, 15];
let failures = 0;
let retryAt = 0;
let failedToken: string | null | undefined;

export type DeskSyncResult = {
  status: SyncStatusView;
  /** Local rows this run inserted or changed. */
  pulled: number;
  revision: number;
};

/**
 * Single flight: callers that arrive during a run share its result. After a
 * failure, automatic runs wait longer each time; `force` ("Sync now") does not.
 */
export function runDeskSync(
  sessionToken?: string | null,
  { force = false } = {},
) {
  // A new sign-in is a new reason to try.
  if (sessionToken !== failedToken) failures = retryAt = 0;
  if (!activeRun && !force && Date.now() < retryAt) {
    return getSyncStatus().then((status) => ({ status, pulled: 0, revision }));
  }
  activeRun ??= syncDesk(sessionToken).finally(() => {
    activeRun = null;
  });
  return activeRun;
}

/** Send everything written so far, waiting out a run that started earlier. */
export async function flushDeskSync(sessionToken?: string | null) {
  await activeRun;
  await runDeskSync(sessionToken, { force: true });
  const outbox = await listOutbox();
  return !outbox.some((row) => row.entity === "users");
}

async function readSyncState() {
  return qGet(
    getLocalDb()
      .select()
      .from(syncState)
      .where(eq(syncState.gymId, currentGymId())),
  );
}

async function syncDesk(
  sessionToken?: string | null,
): Promise<DeskSyncResult> {
  if (!(await isDeskCloud())) {
    return { status: await getSyncStatus(), pulled: 0, revision };
  }
  let applied = 0;

  await getHosted();
  const hostedKind = getHostedKind();
  if (!(await listOutbox()).length) {
    const localMember = await qGet(
      getLocalDb()
        .select()
        .from(members)
        .where(eq(members.gymId, currentGymId()))
        .limit(1),
    );
    const state = await readSyncState();
    if (localMember && !state?.pullCursor && !state?.lastSyncAt) {
      await snapshotLocalToOutbox();
    }
  }
  // `saveReply` needs a row to keep the cursor in.
  if (!(await readSyncState())) await writeSyncState({ hostedKind });

  try {
    const gymId = currentGymId();
    const server = cloudServerUrl();
    let cursor = (await readSyncState())?.pullCursor ?? null;
    let held: SyncChange[] = [];
    const refused: Rejection[] = [];
    let more = true;

    while (more) {
      const queued = collapse(await listOutbox());
      const batch = queued.slice(0, PUSH_BATCH);
      const changes = batch.map((entry) => entry.change);
      let reply: SyncReply;
      if (server) {
        if (!sessionToken) throw new Error(SIGN_IN_AGAIN);
        reply = await remoteSync(server, changes, cursor, sessionToken);
      } else {
        await pushChangesToHosted(changes, gymId);
        reply = await collectChangesSince(cursor, gymId);
      }
      more = Boolean(reply.hasMore) || queued.length > batch.length;
      const saved = await saveReply(
        reply,
        batch.flatMap((entry) => entry.ids),
        held,
        !more,
      );
      applied += saved.applied;
      held = saved.waiting;
      refused.push(...saved.rejected);
      cursor = reply.cursor;
    }

    failures = retryAt = 0;
    const remaining = await pendingOutboxCount();
    await writeSyncState({
      lastSyncAt: new Date().toISOString(),
      lastError: rejectionMessage(refused),
      status: remaining ? "pending" : "synced",
      hostedKind,
    });
  } catch (error) {
    let message = error instanceof Error ? error.message : String(error);
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    const offline =
      timedOut ||
      /fetch|network|ECONNREFUSED|ENOTFOUND|offline/i.test(message) ||
      message.includes("Failed to fetch");
    if (timedOut) message = "The cloud server did not answer in time.";
    if (message !== SIGN_IN_AGAIN) {
      const wait = RETRY_MINUTES[Math.min(failures, RETRY_MINUTES.length - 1)];
      failures++;
      retryAt = Date.now() + wait * 60_000;
      failedToken = sessionToken;
    }
    await markOutboxError(
      (await listOutbox()).map((r) => r.id),
      message,
    );
    await writeSyncState({
      lastError: message,
      status: offline ? "offline" : "error",
      hostedKind,
    });
  }

  if (applied) revision++;
  return { status: await getSyncStatus(), pulled: applied, revision };
}

export async function listSyncRejections() {
  return qAll(
    getLocalDb()
      .select()
      .from(syncRejections)
      .where(eq(syncRejections.gymId, currentGymId()))
      .orderBy(desc(syncRejections.id)),
  );
}

export async function dismissSyncRejection(id: number) {
  await withTransaction(async (db) => {
    await qRun(db.delete(syncRejections).where(eq(syncRejections.id, id)));
  }, getLocalDb());
}

export async function getSyncStatus(): Promise<SyncStatusView> {
  const mode = (await isCloudMode()) ? "cloud" : "local";
  if (mode === "local" || isHostedProcess()) {
    return {
      mode,
      state: mode === "local" ? "local" : "synced",
      pendingCount: 0,
      lastSyncAt: null,
      lastError: null,
      hostedKind: getHostedKind(),
      fallback: mode === "cloud" && getHostedKind() === "mock",
      message:
        mode === "local"
          ? "Local only — data stays on this PC."
          : getHostedKind() === "mock"
            ? "Cloud fallback: using a local hosted SQLite file because Turso secrets are missing."
            : "Hosted cloud database.",
    };
  }

  const pendingCount = await pendingOutboxCount();
  const state = await qGet(
    getLocalDb()
      .select()
      .from(syncState)
      .where(eq(syncState.gymId, currentGymId())),
  );
  const hostedKind = getHostedKind();
  const fallback = hostedKind === "mock" && !cloudServerUrl();
  let status: SyncStatusView["state"] = state?.status ?? "idle";
  if (pendingCount && status !== "error" && status !== "offline") {
    status = "pending";
  }
  if (!state?.lastSyncAt && !pendingCount && status === "idle") {
    status = "idle";
  }

  let message = "Synced with the hosted gym database.";
  if (fallback) {
    message =
      "Cloud fallback: no Turso secrets or SPRING_CLUB_CLOUD_URL. Syncing to a local hosted SQLite mock so the desk still runs.";
  }
  if (status === "pending") {
    message = `${pendingCount} write${pendingCount === 1 ? "" : "s"} waiting to sync. The desk still works offline.`;
  } else if (status === "offline") {
    message =
      state?.lastError ||
      "Offline — sales and member changes are queued and will sync when the network returns.";
  } else if (status === "error") {
    message = state?.lastError || "Sync failed. Local data is unchanged.";
  } else if (status === "idle") {
    message = fallback
      ? "Cloud mode is on. Sync has not run yet; the mock hosted database is ready."
      : "Cloud mode is on. Sync has not run yet.";
  }

  return {
    mode: "cloud",
    state: status,
    pendingCount,
    lastSyncAt: state?.lastSyncAt ?? null,
    lastError: state?.lastError ?? null,
    hostedKind,
    fallback,
    message,
  };
}

