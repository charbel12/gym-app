# 04. Sync reliability

**Goal:** no lost changes when several devices share a gym.

**Needs:** 02 (rules for who may push) and 03 (transactions, UTC, stock history).

## Problems
1. **Missed changes.** Pull asks for rows with `updatedAt` later than the last one seen. If desk B works offline at 10:00 and uploads at 12:00, desk A, already at 11:00, never receives them.
2. **Slow pulls.** `collectChangesSince` reads every row of every table on each sync, then filters in JavaScript.
3. **Ordering.** Rows with the same timestamp have no stable order, so a child can arrive before its parent and fail its foreign key.
4. **Partial uploads.** The server applies changes one by one, so an error leaves some applied.
5. **One bad row** makes every later sync fail.

## Steps

### 1. Number changes on the server
- New hosted table `sync_log`: `seq INTEGER PRIMARY KEY AUTOINCREMENT`, `gym_id`, `entity`, `entity_id`, `created_at`. Index `(gym_id, seq)`. It is not a business table and never syncs.
- Add an entry, in the same transaction as the data:
  - when `/api/cloud/sync` applies a change
  - when the hosted web app writes. `afterWrite` currently does nothing there, because `enqueueOutbox` returns early
  - in the mock path, `pushChangesToHosted`
- Log server-side changes to rows too, such as recalculated stock.
- Backfill once: log all existing rows, in `TABLES` order.

### 2. Pull by number
- Cursor format: `seq:123`. Anything else, including old timestamps, means a full pull.
- Read the log after the cursor in pages of 500, keep the newest entry per row, then load only those rows. Return `hasMore`; the desk repeats until it is false.
- Save the cursor in the same transaction as the applied rows.
- Apply rows in `TABLES` order inside a page. If a child's parent is on a later page, hold the child until the parent arrives and do not advance the cursor past it.

### 3. Push safely
- Send at most 200 changes at a time, combining several edits to one row into the latest.
- Apply each batch in one transaction. Sending the same batch twice must be harmless, because a response can be lost.
- Return each change as `applied`, `stale` or `rejected`. Remove all three from the outbox, and keep rejected ones with their reason in a `sync_rejections` table.
- Any other failure leaves the outbox untouched. Retry after 1, 2, 5 and then 15 minutes. "Sync now" skips the wait.

### 4. Conflicts
- Keep last-write-wins per row. Payments, sales and stock moves are only ever added, so they do not conflict.
- Device clocks can be wrong. The server clamps `updatedAt` to at most its own time.

### 5. Show it
- Settings: last sync, waiting changes, and rejected changes in plain words, with a dismiss button.
- Move technical details such as "Mock hosted DB" under a Details toggle.

## Compatibility
Desks update at different times. An old desk sends a timestamp cursor and expects `changes` and `cursor`. It will do a full pull every time: slow but correct. Deploy the server first.

## Done when
- [ ] Test: the 10:00 / 11:00 / 12:00 case above reaches desk A
- [ ] Test with three databases (server and two desks): random edits and disconnections end with identical data
- [ ] Test: the same push twice creates no duplicates
- [ ] Test: one rejected change does not stop the others
- [ ] A sync with nothing new reads no business tables
- [ ] Verified against a real Turso test database, not only the mock. If no credentials are available, say so
