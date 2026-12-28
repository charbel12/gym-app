# Spring Club: implementation plans

Written 2026-12-22 from a review of commit `18f4e46`. Each plan is one piece of work, meant for one fresh session and one branch.

## Order

| # | Plan | Why here | Needs | Status |
| --- | --- | --- | --- | --- |
| 00 | [Foundations](00-foundations.md) | Tests and a benchmark, so later plans can prove they work | none | Done |
| 01 | [Page speed](01-page-speed.md) | The slowness you feel | 00 | Done |
| 02 | [Security](02-security.md) | **Required before cloud mode holds real data** | 00 | Done |
| 03 | [Data integrity](03-data-integrity.md) | Correct money, dates, expiry and stock | 00 | Done |
| 04 | [Sync reliability](04-sync-reliability.md) | **Required before two devices share a gym** | 02, 03 | Done (not tried on a real Turso database) |
| 05 | [Design](05-design.md) | Layout, colors, UI/UX | 01, 03 | Built; screenshots awaiting your approval |
| 06 | [Renewals and WhatsApp](06-renewals-whatsapp.md) | Quick win | 03, 05 | Done (desktop app link not tried packaged) |
| 07 | [Payments and balances](07-payments-balances.md) | Base for cash closing | 03 | Done |
| 08 | [Refunds, expenses, audit log](08-refunds-expenses-audit.md) | Real profit and accountability | 07 | Done |
| 09 | [Cash closing](09-cash-closing.md) | End-of-day count in USD and LBP | 07, 08 | Done |
| 10 | [Backup, export, receipts](10-backup-export-receipts.md) | Protects local-only gyms | 03 | Built; not tried on Windows or in Excel |
| 11 | [Check-in](11-check-in.md) | Front-desk speed | 03, 05 | Built; not tried with a USB scanner |
| 12 | [Class booking](12-class-booking.md) | Uses the plan credits already stored | 11 | Done with the default owner decisions |
| 13 | [Long-term hardening](13-long-term-hardening.md) | Years of data, unattended use, error logs | 10 | Done (new installer not yet run on a PC) |
| - | [Backlog](backlog.md) | Not planned in detail | | |

If cloud mode is about to go live, do 02, 03 and 04 before 01. Plan 10 can move earlier: its backup part has no other dependency.

## Starting a session

Paste this, changing the file name:

> Read AGENTS.md, docs/plans/README.md and docs/plans/01-page-speed.md. Implement that plan only, on a new branch. Follow the shared rules. Work through the steps in order, run every check in "Done when", and report anything you could not verify. Do not commit until I ask.

## Shared rules

1. **Next.js is a modified version.** Before writing Next code, read the matching guide in `node_modules/next/dist/docs/app/`.
2. **Never test on real data.** `data/gym.sqlite` belongs to the gym. Set `SPRING_CLUB_DATA_DIR` to a temporary folder for tests, benchmarks and manual checks. `npm run db:seed` **deletes every row** before loading demo data.
3. **Line numbers are from `18f4e46`** and will drift. Find code by function name.
4. **Stay in scope.** Record unrelated problems in `backlog.md` instead of fixing them.
5. **Keep the layers.** Pages and components never import `src/db`. Reads go in `src/data/queries.ts`, writes in `src/data/mutations.ts`, server actions in `src/lib/actions.ts`. `src/lib/queries.ts` re-exports reads, so add new ones there too.
6. **Every server action checks permission** with `requireActor()` or `requireOwner()` and validates its input.
7. **Three run modes must keep working:** local desk, cloud desk (local SQLite plus sync), and hosted web (`SPRING_CLUB_HOSTED=1`, Turso/libSQL, async).
8. **Money is integer USD cents.** LBP is for display and entry only.
9. **Port 43127 may be taken.** Use `npx next dev -H 127.0.0.1 -p 43210`.
10. When finished, update the Status column above and any README section that changed.

### Checklist: adding a table

- [ ] `src/db/schema.ts`: table with `gymId`, `createdAt`, `updatedAt`, plus an entry in `BUSINESS_TABLES`
- [ ] `src/db/migrate.ts`: `CREATE TABLE IF NOT EXISTS` in `CREATE_SQL`
- [ ] `src/db/migrate.ts`: indexes in `INDEX_SQL` (added by plan 01)
- [ ] `src/data/sync.ts`: entry in `TABLES`, parents before children
- [ ] Sync role policy (added by plan 02): who may push it
- [ ] Mutations use `newRowId()`, `withTransaction` (plan 03) and `afterWrite`
- [ ] `src/db/seed.ts`: delete it in the right foreign-key order

### Checklist: adding a column

- [ ] `schema.ts`, `CREATE_SQL` **and** `ALTERS` (existing databases only get it through `ALTERS`)
- [ ] `NOT NULL` columns need a default in the `ALTER`
- [ ] Any index on it goes in `INDEX_SQL`, never `CREATE_SQL`, because `CREATE_SQL` runs before `ALTERS`

### Backfills in cloud mode

The desk and hosted databases each run migrations. A backfill that inserts rows must use an id computed from the source row, or sync will create duplicates. Use `2 ** 49 + sourceId`: random ids stay below `2 ** 48`, and the result is still a safe integer.
