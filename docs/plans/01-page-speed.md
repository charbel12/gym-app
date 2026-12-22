# 01. Page speed

**Goal:** pages stay fast as the gym grows, and the network never blocks a page.

## Measured problem

Production build on a Mac, median of repeated requests:

| Page | 6 members | 2,000 members | 2,000 members, cloud with 150 ms delay |
| --- | --- | --- | --- |
| Dashboard | 13 ms, 54 KB | 46 ms, 1.7 MB | 247 ms |
| Members | 11 ms, 89 KB | 162 ms, 8.2 MB | 339 ms |
| Plans | 8 ms, 113 KB | 131 ms, 7.4 MB | 315 ms |
| Revenue | 6 ms, 66 KB | 172 ms, 5.5 MB | 365 ms |

- With a cloud server that accepts connections but never answers, a page was still unfinished after 20 seconds.
- Opening the dashboard with 2,000 members preloaded about 5.4 MB of other pages.
- Dev mode is slower by nature: 170-290 ms for a first visit. Judge speed on a production build.

## Steps

### 1. Stop sync from blocking pages (do this first)
- `src/app/(app)/layout.tsx` awaits `maybeSyncOnRequest(token)`. Replace it with `getSyncStatus()`, which only reads local state.
- Add `POST /api/desk/sync`: require an actor, run `runDeskSync`, return the status and the number of rows pulled.
- Add a small client component to the layout, rendered only for a cloud desk. It calls the route on mount, every 60 seconds while visible, and on the browser `online` event. Call `router.refresh()` only when rows were pulled, and never while a dialog is open or a form has unsaved input.
- `afterMutation()` in `actions.ts` awaits `runDeskSync` too. Use `after()` from `next/server`, reading the session **before** scheduling it. The outbox already makes the write durable, so a lost background run is retried by the timer.
- Make `runDeskSync` single-flight: if a run is active, return its promise.
- Add `signal: AbortSignal.timeout(10_000)` to the fetch in `remoteSync`, and count timeouts as `offline`.

### 2. Paginate and filter in SQL
Page size 50, with the page number in the URL.

- **Members:** `listMembers` loads everyone and filters in JavaScript. Use `LIKE` on name, email and phone, escaping `%`, `_` and `\`. Add `LIMIT/OFFSET` and a separate count. Fetch subscriptions only for the visible member ids, and all of them only for the selected member. The selected member may be on another page, so load it by id.
- **Plans:** it loads every subscription ever made, then filters. Filter on status in SQL and paginate.
- **Revenue:** get totals with `SUM` across the whole range, separately from the visible rows. Build the ledger with one `UNION ALL` over payments and sales, ordered by date then id, with `LIMIT/OFFSET`. Load sale items only for visible sales. Totals must not change with the page.
- **Dashboard:** show the first 10 expiring members, a real count, and a link to the rest.
- **Member detail:** latest 50 payments, with a way to see more.
- Add a shared `src/components/pagination.tsx` that keeps the other query parameters. A new search returns to page 1.

### 3. Indexes
The only index today is `users_gym_email`. Create `INDEX_SQL` in `migrate.ts` and run it **after** `ALTERS` in both `migrateSqlite` and `migrateLibsql` (`hosted.ts`). Old databases do not have `gym_id` until `ALTERS` has run.

```sql
CREATE INDEX IF NOT EXISTS members_gym_name ON members (gym_id, full_name);
CREATE INDEX IF NOT EXISTS subs_gym_status_end ON subscriptions (gym_id, status, end_date);
CREATE INDEX IF NOT EXISTS subs_member ON subscriptions (member_id, created_at);
CREATE INDEX IF NOT EXISTS payments_gym_paid ON payments (gym_id, paid_at);
CREATE INDEX IF NOT EXISTS payments_member ON payments (member_id, paid_at);
CREATE INDEX IF NOT EXISTS sales_gym_sold ON sales (gym_id, sold_at);
CREATE INDEX IF NOT EXISTS sale_items_sale ON sale_items (sale_id);
CREATE INDEX IF NOT EXISTS stock_moves_product ON stock_moves (product_id);
```

`date(paid_at) = ?` cannot use an index. Plan 03 replaces those with ranges; do not change the date logic here.

### 4. Preload less
- `app-sidebar.tsx` uses `prefetch`, which loads each full page. Make a `NavLink` that preloads on hover or focus, following `HoverPrefetchLink` in `node_modules/next/dist/docs/app/guides/prefetching.md`.
- Use `prefetch={false}` on the member table rows.

### 5. One loading effect
One click currently triggers a progress bar, a skeleton overlay, a page fade and a view transition.
- Keep `NavProgress` and the `loading.tsx` skeletons.
- Remove `route-pending.tsx` and `template.tsx`, plus CSS that is no longer used (`sc-pending-overlay`, view-transition rules). `sc-page-enter` is also used on the login page, so check before removing it.
- Delay the progress bar by about 120 ms so fast pages show nothing.

## Out of scope
Changing database, switching to Cache Components, or restyling (plan 05).

## Done when
- [ ] `npm run bench`: every page under 200 KB of HTML and under 50 ms median with 2,000 members
- [ ] With a cloud server that never answers, every page still finishes in under 200 ms and sync shows Offline after about 10 seconds
- [ ] A write made offline shows as pending, then syncs when the server returns
- [ ] Opening the dashboard preloads no other full page
- [ ] Tests: search with `%` and `_`, page 1 and last page, revenue totals equal across pages
- [ ] An old database without `gym_id` columns still migrates
- [ ] Searching, choosing a member and using Back all work in the browser
