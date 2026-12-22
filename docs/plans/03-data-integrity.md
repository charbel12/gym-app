# 03. Data integrity

**Goal:** money, dates, memberships and stock are always correct.

## Problems

| Problem | Where |
| --- | --- |
| Subscriptions never expire; `active` stays after the end date | No code sets `expired` |
| Unfreezing clears `frozenAt` but does not return the frozen days | `freezeSubscription` |
| Renewing while frozen also loses those days | `renewSubscription` |
| A sale is many separate writes, so a crash leaves half of it | `completeSale` and most mutations |
| `createMember` saves the member, then may fail on the plan | `createMember` |
| Sale quantity is not checked: a negative number adds stock and lowers the total, and a repeated product can pass the stock check | `completeSale` |
| Mutations write local time with an offset, other code writes UTC `Z`, and they are compared as text | `nowIso` in `mutations.ts` |
| "Today" is the UTC date. In Lebanon, sales between midnight and 2 or 3 am count for the previous day on the dashboard | `sqlToday` |

## Decisions already made
- The gym day follows `settings.timezone`, default `Asia/Beirut`.
- A subscription is valid through the whole of its end date.
- Expiry is **calculated when reading**, not written by a job. That works offline and creates no sync conflicts.

## Steps

### 1. Transactions
`db.transaction(async ...)` throws on better-sqlite3: "Transaction function cannot return a promise". The hosted libSQL driver needs the async form. Add `src/data/transaction.ts`:

- `withTransaction(fn)` passes `fn` the database handle to use.
- **SQLite:** a promise queue so only one runs at a time, then `BEGIN IMMEDIATE`, `await fn(db)`, `COMMIT`, or `ROLLBACK` on error. Use `db.$client.exec`.
- **libSQL:** `db.transaction(async (tx) => fn(tx))`.
- All writes share one SQLite connection, so **every** write must go through the queue, including sync's `applyChanges`, outbox cleanup and sync state. Otherwise an unrelated write can be rolled back with someone else's transaction.
- Never nest calls (they would deadlock) and never await network calls inside one.
- Convert every mutation. `enqueueOutbox` runs inside the same transaction, so data and outbox always agree.
- Mutations report problems by returning `{ error }`, which would commit. Validate before the first write, or throw a typed error that the wrapper turns back into `{ error }` after rollback.

### 2. Validate input
Use `zod` schemas in `src/data/validation.ts`:
- Sale: quantity is an integer of at least 1; merge repeated products before the stock check
- Money: finite and not negative; plan duration: integer of at least 1
- Stock: threshold of 0 must be allowed (`|| 5` currently turns 0 into 5)
- Payment method: `cash`, `card` or `transfer`
- `createMember`: check the plan before inserting
- `assignSubscription` and `recordPayment`: the member exists in this gym

### 3. One time format
- Store every timestamp as `new Date().toISOString()`, including in `seed.ts`. Keep `startDate`, `endDate` and `frozenAt` as plain dates.
- Add `src/lib/dates.ts`: `gymToday(tz)`, `gymDayRange(date, tz)` returning UTC start and end, `addDays(date, n)`, `daysBetween(a, b)`. Use `@date-fns/tz`. Lebanon changes its clocks at midnight, so on one spring day midnight does not exist; test that date.
- Do date-only maths on `YYYY-MM-DD` values in UTC. `new Date("2026-12-22")` followed by local formatting can move a day.
- Migration: convert timestamps with an offset to UTC in JavaScript, on SQLite and libSQL. It keeps the same instant and is safe to repeat. Reset `pull_cursor` to null afterwards.
- In `applyChanges`, normalise incoming timestamps, because an older desk may still send the old format.
- Replace `date(paid_at) = ?` with `paid_at >= start AND paid_at < end` on the dashboard and in revenue. Group the 7-day chart by gym day.

### 4. Membership rules
- Add `subscriptionState(sub, today)`: `cancelled` or `frozen` as stored, otherwise `expired` when `endDate < today`, else `active`. Provide a matching SQL condition and test that the two agree.
- Member status for display: paused if a subscription is frozen, active if one is valid, expired if all have ended, otherwise "No plan". Remove Expired from the edit form. A manual pause still wins.
- "Active members" counts distinct members with a valid subscription.
- Unfreeze: `endDate = endDate + daysBetween(frozenAt, today)`.
- Renew while frozen: return the frozen days first, then add the plan's duration.
- Only active subscriptions can be frozen.
- Assigning a plan when one is still valid: allow it, but show a warning in the dialog.

### 5. Stock comes from its history
- `quantity_on_hand` becomes a cached copy of the sum of `stock_moves.delta`.
- Backfill one "Opening balance" move per product for the difference, with id `2 ** 49 + product.id` (see "Backfills" in the plans README).
- After a sale, adjustment or sync, recalculate the affected products in the same transaction.
- Sync ignores an incoming `quantityOnHand` and recalculates. Two devices selling the same product then both count.
- Selling offline on two devices can take stock below zero. Allow that result after a sync and show it as "Check stock"; keep blocking it at checkout.

## Done when
- [ ] Every problem in the table has a test that fails on the old code
- [ ] A forced error in the middle of a sale leaves no rows and no outbox entries
- [ ] Two sales submitted together never mix or oversell
- [ ] Tests pass with `TZ=UTC`, `TZ=Asia/Beirut` and `TZ=America/New_York`
- [ ] Tested on a **copy** of the real database: row counts and revenue totals match before and after, and stock is unchanged
- [ ] A sale at 00:30 Beirut time appears on the new day on both the dashboard and Revenue
