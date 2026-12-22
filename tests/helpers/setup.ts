import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, vi } from "vitest";

// Runs before every test file, ahead of any app import: the shell's settings
// must not leak in, and nothing may fall back to the repo's data/ folder.
for (const key of Object.keys(process.env)) {
  if (/^(SPRING_CLUB_|TURSO_|FORGE_)/.test(key)) delete process.env[key];
}
const fallbackDir = fs.mkdtempSync(path.join(os.tmpdir(), "spring-club-test-"));
process.env.SPRING_CLUB_DATA_DIR = fallbackDir;

afterAll(() => {
  fs.rmSync(fallbackDir, { recursive: true, force: true });
});

vi.mock("next/headers", () => {
  const jar = new Map<string, string>();
  return {
    cookies: async () => ({
      get: (name: string) =>
        jar.has(name) ? { name, value: jar.get(name)! } : undefined,
      set: (name: string, value: string) => void jar.set(name, value),
      delete: (name: string) => void jar.delete(name),
    }),
    headers: async () => new Headers(),
  };
});
