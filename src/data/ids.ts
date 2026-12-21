import { randomBytes } from "node:crypto";

/**
 * Client-generated row ids so a desk PC and the hosted web app can insert
 * while offline without colliding on SQLite autoincrement values.
 * Seed/demo rows may still use small autoincrement ids.
 */
export function newRowId() {
  let id = 0;
  while (id < 1_000_000) {
    id = randomBytes(6).readUIntBE(0, 6);
  }
  return id;
}
