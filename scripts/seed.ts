import { sql } from "drizzle-orm";
import { getOperationalDb } from "../src/db/index";
import { getLocalDbPath } from "../src/db/paths";
import { members, sales } from "../src/db/schema";
import { seedDatabase } from "../src/db/seed";

/** Loading demo data deletes every row, so never do it to a gym in use. */
async function main() {
  const hosted = process.env.SPRING_CLUB_HOSTED === "1";
  console.log(
    `Database: ${hosted ? (process.env.TURSO_DATABASE_URL ?? "hosted mock") : getLocalDbPath()}`,
  );

  if (!process.argv.includes("--force")) {
    const db = await getOperationalDb();
    for (const table of [members, sales]) {
      const row = await db
        .select({ c: sql<number>`count(*)` })
        .from(table)
        .get();
      if (row?.c) {
        console.error(
          "This database already has data. Demo data would delete all of it.\n" +
            "To do that anyway: npm run db:seed -- --force",
        );
        process.exit(1);
      }
    }
  }

  await seedDatabase();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
