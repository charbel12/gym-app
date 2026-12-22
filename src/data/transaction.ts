import { getOperationalDb, type AppDb } from "@/db";

type SqliteClient = { prepare: unknown; exec: (sql: string) => unknown };

const globals = globalThis as unknown as {
  springWriteQueues?: WeakMap<object, Promise<unknown>>;
};

/**
 * Run writes as one unit: all of them are saved, or none.
 *
 * Every write in the app must come through here. A SQLite file has one shared
 * connection, so a write outside the queue could be rolled back along with
 * someone else's transaction. Never nest calls (the inner one would wait for
 * the outer one forever) and never wait for the network inside one.
 */
export async function withTransaction<T>(
  fn: (db: AppDb) => Promise<T>,
  target?: AppDb,
): Promise<T> {
  const db = target ?? (await getOperationalDb());
  const client = (db as unknown as { $client: SqliteClient }).$client;

  // Hosted libSQL has real async transactions.
  if (typeof client.prepare !== "function") {
    type Run = (inner: (tx: AppDb) => Promise<T>) => Promise<T>;
    const run = (db.transaction as unknown as Run).bind(db);
    return run(fn);
  }

  const queues = (globals.springWriteQueues ??= new WeakMap());
  const turn = (queues.get(client) ?? Promise.resolve()).then(async () => {
    client.exec("BEGIN IMMEDIATE");
    try {
      const result = await fn(db);
      client.exec("COMMIT");
      return result;
    } catch (error) {
      client.exec("ROLLBACK");
      throw error;
    }
  });
  queues.set(
    client,
    turn.catch(() => undefined),
  );
  return turn;
}

/** A problem to show the user. Throwing it undoes the transaction. */
export class UserError extends Error {}

/** A transaction whose `UserError`s come back as `{ error }`. */
export async function mutate<T>(
  fn: (db: AppDb) => Promise<T>,
): Promise<T | { error: string }> {
  try {
    return await withTransaction(fn);
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}
