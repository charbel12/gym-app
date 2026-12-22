import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { vi } from "vitest";

const REPO_DATA = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../data",
);

type Handle = { $client?: { close?: () => void } };

const globals = globalThis as unknown as {
  springLocalDb?: Handle;
  springHosted?: { db?: Handle };
};

/** Close cached database handles so the next import opens a fresh folder. */
export function closeTestDb() {
  globals.springLocalDb?.$client?.close?.();
  globals.springHosted?.db?.$client?.close?.();
  delete globals.springLocalDb;
  delete globals.springHosted;
}

/**
 * An empty database in a temporary folder. App modules must be imported with
 * `await import(...)` after this resolves.
 */
export async function createTestDb(env: Record<string, string> = {}) {
  closeTestDb();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spring-club-test-"));
  Object.assign(process.env, env, { SPRING_CLUB_DATA_DIR: dir });
  vi.resetModules();

  const { getDataDir } = await import("@/db/paths");
  if (path.resolve(getDataDir()) === REPO_DATA) {
    throw new Error("Tests must never open the repo's data/ folder");
  }

  return {
    dir,
    cleanup() {
      closeTestDb();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
