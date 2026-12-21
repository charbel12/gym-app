import { getLocalDb, type LocalDb } from "./local";
import { getHostedDb } from "./hosted";

export type AppDb = LocalDb;

/** Desk / local operational store. Always SQLite on this machine. */
export const db = getLocalDb();

export function isHostedProcess() {
  return process.env.SPRING_CLUB_HOSTED === "1";
}

/** DB the current process reads and writes for gym operations. */
export async function getOperationalDb(): Promise<AppDb> {
  if (isHostedProcess()) {
    return getHostedDb();
  }
  return getLocalDb();
}

export { getLocalDb } from "./local";
export { getHosted, getHostedDb, getHostedKind, hasTursoSecrets } from "./hosted";
