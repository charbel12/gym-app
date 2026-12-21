# Spring Club — Local / Cloud plan

One codebase, two modes. Same screens. A setting chooses storage.

| Mode | Desk | Online |
| --- | --- | --- |
| **Local only** | SQLite on this PC | No |
| **Cloud** | Same local features | Sync to hosted DB + web login |

Do **not** fork two apps, two UIs, or two repos.

## Goals for this slice

1. Put all reads/writes behind a single data layer so SQLite and cloud can swap without rewriting pages.
2. Add a **Local only / Cloud** setting (default: local).
3. Local mode keeps today’s behavior: SQLite, single admin password, Windows install, web dev server.
4. Cloud mode: same UI, gym identity (`gym_id`) on every business row, users instead of one shared password, and a sync path to a hosted database.
5. Cloud web: the hosted app talks to the hosted DB so the owner can open the gym from a browser while the desk uses the installed app.
6. Keep the desk usable if the network is down: local cache, queue writes, sync when online. Skip multi-PC conflict-free merge in this slice (last-write-wins + visible sync status is enough).

## Out of scope (later)

- Check-in, WhatsApp expiry list, classes, staff roles beyond owner/desk
- Selling/onboarding many gyms from a super-admin console
- Full CRDT / offline conflict UI
- Rewriting to Tauri

## Architecture

```
UI (Next.js pages + forms)
        │
        ▼
  Data layer (queries / actions)
        │
   ┌────┴────┐
   ▼         ▼
Local     Cloud client
SQLite    │ local cache (SQLite)
          │ sync worker
          ▼
     Hosted DB + API
```

- **Local:** `SPRING_CLUB_MODE=local` (or settings). Data in `data/gym.sqlite` / `%APPDATA%\spring-club\data\`.
- **Cloud:** env or settings point at the hosted API. Desktop still keeps a local SQLite cache. Browser hits the hosted app.
- Cheap hosted path: Turso/libSQL or Postgres. Pick one, document it, ship a mock/local fallback if secrets are missing so the UI still runs.

## Data model changes

Add to every business table: `gym_id` (required in cloud; default gym in local).

New tables:

- `gyms` — id, name, mode, created_at
- `users` — id, gym_id, email, password_hash, role (`owner` | `desk`)
- `sync_outbox` — pending local writes (cloud mode)
- `sync_state` — last pull cursor / last error

Keep amounts as USD cents. Keep USD/LBP display.

## Auth

- **Local:** keep `FORGE_ADMIN_PASSWORD` / `forge-admin`.
- **Cloud:** email + password per user, session cookie, gym scoped from the user. Do not mix the two on the same request path without an explicit mode check.

## UI

- Settings (or sidebar): mode switch **Local only** | **Cloud**.
- Cloud: sign-in, gym name, sync status (synced / pending / error / offline).
- Local: no sync chrome.
- Existing pages (dashboard, members, plans, inventory, sell, revenue) stay; they call the data layer only.

## Desktop + web

- Windows Electron app remains the desk client.
- Local mode: embedded Next + local SQLite (current).
- Cloud mode: same window, talks to hosted API (or hosted URL). Web app is the same Next app deployed with cloud env.

## Implementation order

1. Data-layer extraction; pages must not import `db` directly.
2. Settings: mode flag + UI.
3. `gym_id` + default local gym; local mode still works.
4. Users table; cloud login path; local login unchanged.
5. Hosted DB driver + env (`TURSO_*` or `DATABASE_URL`); mock if unset.
6. Sync: outbox push, pull since cursor, status in the shell.
7. README: how to run local, how to run cloud, env vars, Windows build.
8. Verify: local CRUD still works; cloud mode with mock/fallback; build passes.

## Branching

- `main` — current Spring Club app (members, plans, inventory, revenue, Electron).
- `cursor/local-cloud-modes-58d1` — this plan’s implementation.

Commit in small steps. Push the feature branch. Do not open a PR unless asked.

## Verify before done

- `npm run build` succeeds
- Local mode: create member + plan, sell a product, see revenue
- Mode switch visible; local mode has no cloud dependency
- Cloud mode without secrets: clear fallback, app still loads
- README updated

## Status (this slice)

Implemented on `cursor/local-cloud-modes-58d1`:

1. Data layer in `src/data/` — pages and forms do not import `db`.
2. **Local only / Cloud** setting (default local) in the sidebar and Settings. Desk cloud accounts cannot switch mode.
3. `gym_id` on business rows plus a default gym (`id = 1`). Local mode keeps working. Sync apply binds payload `gym_id` to the session gym.
4. `users` table and cloud email/password login. Local password auth stays `forge-admin` until Settings changes it. Owners add desk users; owner vs desk permissions are enforced.
5. Hosted DB is **Turso/libSQL** (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`). Missing secrets fall back to `data/hosted.sqlite`.
6. Cloud desk: local SQLite cache, `sync_outbox`, pull cursor, last-write-wins, visible sync status, offline queue.
7. New rows use client-generated 48-bit integer ids so desk and hosted inserts do not collide on autoincrement. Seed rows keep small ids.
8. `/api/cloud/status` requires a cloud session. Packaged Electron reads `cloud.env` for desk cloud URL and session secret.
9. README documents local vs cloud, env vars, roles, and the Windows build.

Out of scope items above are still later work, including CRDT / conflict merge UI.
