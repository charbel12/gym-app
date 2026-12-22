# 10. Backup, export and receipts

**Goal:** a gym never loses its data, and can take it out of the app.

**Needs:** 03 for export and receipts. The backup part can be done at any time.

## Part A: backup
1. `src/data/backup.ts` uses better-sqlite3's `.backup()`. Do not copy the file: recent data may still be in the `-wal` file.
2. Automatic: once a day on first use, into `<data folder>/backups/gym-YYYY-MM-DD.sqlite`. Keep 14 daily and 6 monthly. Run it after the response, and also before any migration that changes data.
3. Check each backup with `PRAGMA integrity_check`. Write to a temporary name and rename when it is good.
4. Settings > Backups (owner only): list, "Back up now", download, and the date of the last good one. Warn after 3 days without one.
5. Recommend a copy on a USB drive or cloud folder, and let the owner choose a second folder.
6. A backup contains personal data and password hashes. Say so beside the download button.

**Restore, Local only mode for now:**
1. Check the uploaded file: valid SQLite, passes the integrity check, has the expected tables, not from a newer app version.
2. Show its date and counts next to the current ones, then require typing RESTORE.
3. Save a safety backup, then store the file as `pending-restore.sqlite`.
4. Swap it in at the next start, inside `createLocalDb` **before** opening the database. Remove the old `-wal` and `-shm` files. If migration fails, put the original back.
5. Block restore in cloud mode with an explanation, because sync would merge old and new data.

The hosted database uses Turso's own backups. Document that instead of building it.

## Part B: export
- CSV for members, payments, sales, stock and the revenue ledger, using the current filters.
- Stream it, and add a UTF-8 BOM so Excel shows Arabic correctly.
- Prefix text cells starting with `=`, `+`, `-`, `@`, tab or return with `'`, so spreadsheet formulas cannot run. Phone numbers start with `+`, so test them.
- Amounts in USD, plus tendered currency and amount once plan 07 exists.
- Owner only. Log it if plan 08 is done.

## Part C: receipts
- `/receipts/sale/[id]` and `/receipts/payment/[id]`, outside the app layout, requiring sign-in.
- Print styles for 80mm rolls and A4: gym name, date, items, total in USD and LBP, method, receipt number.
- Row ids are long random numbers. Show a short reference from the date and the last 5 digits.
- "Print" after a sale and on past ones. Use the browser's print window; direct printer support is in the backlog.

## Done when
- [ ] Back up, change data, restore and restart: the data matches the backup
- [ ] A damaged file, a wrong file and an interrupted restore all leave the current data working
- [ ] Tested in the packaged Windows app. If no Windows PC is available, say so
- [ ] The CSV opens in Excel with Arabic names and `+961` numbers intact
