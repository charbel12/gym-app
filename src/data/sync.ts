import { eq } from "drizzle-orm";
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
  syncState,
  users,
  type BusinessTable,
} from "@/db/schema";
import { currentGymId, isCloudMode, isDeskCloud } from "./context";
import { qAll, qGet, qRun } from "./exec";
import {
  clearOutboxIds,
  listOutbox,
  markOutboxError,
  pendingOutboxCount,
} from "./outbox";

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

const TABLES = {
  gyms,
  settings,
  users,
  members,
  plans,
  subscriptions,
  payments,
  products,
  stock_moves: stockMoves,
  sales,
  sale_items: saleItems,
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
) {
  const table = tableFor(entity);
  if (!table) return false;
  const id = Number(payload.id);
  if (!id) return false;
  const existing = await qGet(
    db.select().from(table).where(eq(table.id, id)),
  );
  const incomingAt = rowUpdatedAt(payload);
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
    if (currentAt && incomingAt && currentAt > incomingAt) {
      return false;
    }
    const rest = { ...payload };
    delete rest.id;
    delete rest.gym_id;
    const stored = existing as Record<string, unknown>;
    if (Object.entries(rest).every(([key, value]) => stored[key] === value)) {
      return false;
    }
    await qRun(db.update(table).set(rest as never).where(eq(table.id, id)));
    return true;
  }
  const insertPayload = { ...payload };
  delete insertPayload.gym_id;
  await qRun(db.insert(table).values(insertPayload as never));
  return true;
}

export async function applyChanges(
  db: Awaited<ReturnType<typeof getHostedDb>>,
  changes: SyncChange[],
  gymId = currentGymId(),
) {
  let changed = 0;
  for (const raw of changes) {
    const change = bindChangeToGym(raw, gymId);
    if (change.op === "delete") {
      const table = tableFor(change.entity);
      if (!table) continue;
      const existing = await qGet(
        db.select().from(table).where(eq(table.id, change.entityId)),
      );
      if (existing) {
        const existingGym = payloadGymId(
          change.entity,
          existing as Record<string, unknown>,
          change.entityId,
        );
        if (existingGym && existingGym !== gymId) {
          throw new Error(`Sync change is outside gym ${gymId}`);
        }
      }
      await qRun(db.delete(table).where(eq(table.id, change.entityId)));
      if (existing) changed++;
      continue;
    }
    if (await upsertRow(db, change.entity, change.payload, gymId)) changed++;
  }
  return changed;
}

export async function collectChangesSince(
  cursor: string | null,
  gymId = currentGymId(),
) {
  const db = await getHostedDb();
  const changes: SyncChange[] = [];

  const gym = await qGet(db.select().from(gyms).where(eq(gyms.id, gymId)));
  if (gym && (!cursor || gym.createdAt > cursor)) {
    changes.push({
      entity: "gyms",
      entityId: gym.id,
      op: "upsert",
      payload: gym as unknown as Record<string, unknown>,
      updatedAt: gym.createdAt,
    });
  }

  for (const entity of Object.keys(TABLES) as (keyof typeof TABLES)[]) {
    if (entity === "gyms") continue;
    const table = TABLES[entity];
    const rows = await qAll(
      "gymId" in table
        ? db.select().from(table).where(eq(table.gymId, gymId))
        : db.select().from(table),
    );
    for (const row of rows as Record<string, unknown>[]) {
      const updatedAt = rowUpdatedAt(row);
      if (!cursor || updatedAt > cursor) {
        changes.push({
          entity: entity as BusinessTable,
          entityId: Number(row.id),
          op: "upsert",
          payload: row,
          updatedAt,
        });
      }
    }
  }

  changes.sort((a, b) => (a.updatedAt < b.updatedAt ? -1 : 1));
  const nextCursor =
    changes.reduce((max, c) => (c.updatedAt > max ? c.updatedAt : max), cursor || "") ||
    cursor;
  return { changes, cursor: nextCursor };
}

export async function pushChangesToHosted(
  changes: SyncChange[],
  gymId = currentGymId(),
) {
  const db = await getHostedDb();
  await applyChanges(db, changes, gymId);
}

const SYNC_TIMEOUT_MS = 10_000;

function cloudUrl() {
  return process.env.SPRING_CLUB_CLOUD_URL?.replace(/\/$/, "") || "";
}

async function remoteSync(changes: SyncChange[], cursor: string | null, token: string | null) {
  const base = cloudUrl();
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${base}/api/cloud/sync`, {
    method: "POST",
    headers,
    body: JSON.stringify({ changes, cursor }),
    signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Sync failed (${res.status})`);
  }
  return (await res.json()) as { changes: SyncChange[]; cursor: string | null };
}

export async function snapshotLocalToOutbox() {
  const db = getLocalDb();
  const gymId = currentGymId();
  const { enqueueOutbox } = await import("./outbox");
  for (const entity of Object.keys(TABLES) as (keyof typeof TABLES)[]) {
    const table = TABLES[entity];
    const rows = await qAll(
      entity === "gyms"
        ? db.select().from(gyms).where(eq(gyms.id, gymId))
        : db.select().from(table).where(eq((table as typeof members).gymId, gymId)),
    );
    for (const row of rows as { id: number }[]) {
      await enqueueOutbox(entity, row.id, row);
    }
  }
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
  const db = getLocalDb();
  const gymId = currentGymId();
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
}

let activeRun: Promise<DeskSyncResult> | null = null;
/** Grows whenever a sync changes local rows, so open pages know to reload. */
let revision = 0;

export type DeskSyncResult = {
  status: SyncStatusView;
  /** Local rows this run inserted or changed. */
  pulled: number;
  revision: number;
};

/** Single flight: callers that arrive during a run share its result. */
export function runDeskSync(sessionToken?: string | null) {
  activeRun ??= syncDesk(sessionToken).finally(() => {
    activeRun = null;
  });
  return activeRun;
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
  const pending = await listOutbox();
  if (!pending.length) {
    const localMembers = await qAll(
      getLocalDb()
        .select()
        .from(members)
        .where(eq(members.gymId, currentGymId())),
    );
    const state = await qGet(
      getLocalDb()
        .select()
        .from(syncState)
        .where(eq(syncState.gymId, currentGymId())),
    );
    if (localMembers.length && !state?.pullCursor && !state?.lastSyncAt) {
      await snapshotLocalToOutbox();
    }
  }

  const outbox = await listOutbox();
  const changes: SyncChange[] = outbox.map((row) => ({
    entity: row.entity as SyncChange["entity"],
    entityId: row.entityId,
    op: row.op,
    payload: JSON.parse(row.payload) as Record<string, unknown>,
    updatedAt: row.createdAt,
  }));

  const state = await qGet(
    getLocalDb()
      .select()
      .from(syncState)
      .where(eq(syncState.gymId, currentGymId())),
  );
  const cursor = state?.pullCursor ?? null;

  try {
    let pulled: { changes: SyncChange[]; cursor: string | null };
    const gymId = currentGymId();
    if (cloudUrl()) {
      pulled = await remoteSync(changes, cursor, sessionToken ?? null);
    } else {
      await pushChangesToHosted(changes, gymId);
      pulled = await collectChangesSince(cursor, gymId);
    }

    applied = await applyChanges(getLocalDb(), pulled.changes, gymId);
    if (applied) revision++;
    await clearOutboxIds(outbox.map((r) => r.id));
    const remaining = await pendingOutboxCount();
    await writeSyncState({
      pullCursor: pulled.cursor,
      lastSyncAt: new Date().toISOString(),
      lastError: null,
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
    await markOutboxError(
      outbox.map((r) => r.id),
      message,
    );
    await writeSyncState({
      lastError: message,
      status: offline ? "offline" : "error",
      hostedKind,
    });
  }

  return { status: await getSyncStatus(), pulled: applied, revision };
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
  const fallback = hostedKind === "mock" && !cloudUrl();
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

