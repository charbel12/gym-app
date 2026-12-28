# 13. Long-term hardening

**Goal:** install it at the gym and leave it running for years, and be able to tell what went wrong when something does. Done 2026-12-29.

## Found by the scale test

`npm run bench -- --years 1,10`, median page time on a desktop PC (i5-14400F). "Before" is the build of 2026-12-28.

| With 10 years of data | Before | After |
| --- | --- | --- |
| Dashboard | 182 ms | 104 ms |
| Members page | 362 ms | 90 ms |
| "Owes money" filter | 557 ms | 128 ms |
| Activity log | 299 ms | 16 ms |
| Pages a second, 10 requests at once | 6 | 22 |
| Daily backup check (the app waits) | 10 s | 0.6 s |

10 years means 6,000 members, 900,000 visits and a 290 MB database.

## Changed

- **Queries:** member filter counts read the subscriptions once; "owes" totals balances once; the activity filters skip through an index. New indexes, and a 64 MB page cache.
- **Restore:** `src/proxy.ts` no longer matches the restore route, whose uploads it cut off at 10 MB.
- **Backups:** the second folder is pruned like the first and copied without blocking; the daily check is `quick_check`; restore accepts up to 2 GB.
- **Power cuts:** `synchronous = FULL`.
- **Desktop shell:** another port when 43127 is taken, restart after a server or window crash, checks on the data folder and database at start.
- **Errors:** `app.log` and `install.log` in the app's `logs` folder, an error screen, and a log download in Settings.
- **Installer:** `electron/installer.nsh` refuses Windows older than 10 and starts the bundled runtime and database library once.

## Checked

The packaged app on a throwaway profile: first start, a 29 MB restore, the log download and a killed server. The installer's checks were run from a separate test script.

## Not checked

- Running the new installer on a PC, fresh or over an older version.
- The full-disk message and the old-Windows refusal.
- Cloud mode at this size, and a real Turso database.
