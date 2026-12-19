# Spring Club — Gym Admin

Gym admin for a single club: **members**, **subscription plans**, **inventory**, **retail sales**, and **revenue**.

One codebase, two storage modes:

| Mode | Desk | Online |
| --- | --- | --- |
| **Local only** (default) | SQLite on this PC | No |
| **Cloud** | Same screens + local cache | Sync to a hosted DB, web login |

Primary delivery is a **Windows desktop installer**. The same Next app can run in a browser for development or as the hosted cloud console.

## Local only

Default mode. Data stays in SQLite. Sign in with the shared admin password.

```bash
npm install
npm run db:seed
npm run dev
```

Open [http://127.0.0.1:43127](http://127.0.0.1:43127) and sign in with `forge-admin`.

- Dev / repo data: `data/gym.sqlite`
- Windows install: `%APPDATA%\spring-club\data\gym.sqlite`
- Switch modes from the sidebar or **Settings**

Local mode does not need Turso, a cloud URL, or a network.

## Cloud

Cloud uses the same UI. Desk writes go to the local SQLite cache first, then an outbox syncs to the hosted database (last-write-wins). If the network is down, the desk keeps working and queues writes.

1. In the desk app, choose **Cloud** (sidebar or Settings). You will be signed out.
2. Sign in with a gym user. Default owner: `owner@springclub.local` / `forge-admin`.
3. Watch sync status in the sidebar: synced / pending / error / offline.

### Hosted database (Turso / libSQL)

Picked because it speaks SQLite, matching the local schema and `gym_id` rows.

| Variable | Purpose |
| --- | --- |
| `TURSO_DATABASE_URL` | Turso database URL (`libsql://…`) |
| `TURSO_AUTH_TOKEN` | Turso auth token |
| `SPRING_CLUB_HOSTED=1` | This process is the hosted web app (talks to the hosted DB) |
| `SPRING_CLUB_CLOUD_URL` | Desk sync target, e.g. `https://gym.example.com` |
| `SPRING_CLUB_SESSION_SECRET` | Signs cloud session cookies |
| `SPRING_CLUB_MODE` | Optional override: `local` or `cloud` |
| `FORGE_ADMIN_PASSWORD` | Local-only admin password (default `forge-admin`) |

If `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` are missing, cloud mode uses a **mock hosted SQLite file** at `data/hosted.sqlite` (or `%APPDATA%\spring-club\data\hosted.sqlite`). The app still loads, login works, and the UI shows the fallback.

If `SPRING_CLUB_CLOUD_URL` is unset, the desk syncs in-process to that mock/hosted driver so you can try cloud mode without a second server.

### Hosted web

```bash
SPRING_CLUB_HOSTED=1 TURSO_DATABASE_URL=libsql://… TURSO_AUTH_TOKEN=… npm run build
SPRING_CLUB_HOSTED=1 TURSO_DATABASE_URL=libsql://… TURSO_AUTH_TOKEN=… npm start
```

The owner can open the gym in a browser. The desk installer stays the offline-capable client and syncs to `SPRING_CLUB_CLOUD_URL`.

## Windows installer

Build on a **Windows** PC (x64) with [Node.js 20+](https://nodejs.org/):

```bat
npm install
npm run dist:win
```

Installer output:

`dist-desktop\SpringClubAdmin-Setup-0.1.0.exe`

Install, then launch **Spring Club Admin** from the Start Menu or desktop shortcut.

- Data lives in `%APPDATA%\spring-club\data\gym.sqlite` (survives app updates)
- Default local password: `forge-admin`
- Local mode needs no browser or cloud account
- For cloud on the desk, set `SPRING_CLUB_CLOUD_URL` (and Turso vars on the hosted app) before launch

> Build the installer **on Windows**. Linux/macOS can prepare the app, but native SQLite bindings and the NSIS step need a Windows machine (or Windows CI).

### Desktop preview (any OS, after build)

```bash
npm run desktop:build
npm run electron:preview
```

### Dev: Electron window against the web server

```bash
npm run dev
# other terminal:
npm run electron:dev
```

## Browser / local web (dev)

```bash
npm install
npm run db:seed
npm run dev
```

Open [http://127.0.0.1:43127](http://127.0.0.1:43127).

## Stack

- Next.js (App Router) + TypeScript + Tailwind + shadcn/ui
- SQLite via Drizzle + better-sqlite3 on the desk
- Turso/libSQL for the hosted cloud DB, with a local SQLite mock if secrets are missing
- Electron + electron-builder (Windows NSIS) with a bundled Node runtime
- Display currency: **USD / LBP** with editable rate (amounts stored as USD cents)

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Web dev server on `127.0.0.1:43127` |
| `npm run db:seed` | Reset demo Spring Club data |
| `npm run build` / `npm start` | Production web |
| `npm run desktop:build` | Next standalone + desktop bundle |
| `npm run electron:dev` | Electron window against `next dev` |
| `npm run electron:preview` | Electron + local production server |
| `npm run dist:win` | Windows NSIS installer → `dist-desktop/` |

## What’s included

- Dashboard: active members, expiring soon, today’s income, low stock, 7-day income bars
- Members: search, create/edit (with plan), detail with assign / renew / freeze
- Plans: catalog with create / edit / deactivate
- Inventory: products, low-stock badges, stock adjustments
- Sell (POS): cart checkout that decrements stock and posts retail revenue
- Revenue: date-range ledger for memberships + retail
- Settings: Local only / Cloud, gym id, sync status
