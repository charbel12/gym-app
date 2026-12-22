import { describe, expect, it } from "vitest";
import { createTestDb } from "./helpers/db";

describe("startup", () => {
  it("loses nothing when there are products but no members", async () => {
    const ctx = await createTestDb();
    const first = await import("@/data/mutations");
    await first.createProduct({ name: "Towel", sku: "T", price: "1", quantity: 3 });

    // Open the same folder again, as a restart would.
    const { closeTestDb } = await import("./helpers/db");
    closeTestDb();
    const { vi } = await import("vitest");
    vi.resetModules();
    const q = await import("@/data/queries");

    expect(await q.listAllProducts()).toHaveLength(1);
    expect((await q.listMembers()).total).toBe(0);
    expect((await q.getSettings()).gymName).toBe("Spring Club");
    ctx.cleanup();
  });
});
