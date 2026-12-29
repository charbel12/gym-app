# Spring Club — Gym Admin

Gym admin for a single club: **members**, **subscription plans**, **inventory**, **retail sales**, and **revenue**.

One codebase, two storage modes:

| Mode | Desk | Online |
| --- | --- | --- |
| **Local only** (default) | SQLite on this PC | No |
| **Cloud** | Same screens + local cache | Sync to a hosted DB, web login |

Primary delivery is a **Windows desktop installer**. The same Next app can run in a browser for development or as the hosted cloud console.

## System requirements

For the gym's PC:

| | Needed | Recommended |
| --- | --- | --- |
| Windows | 10, 64-bit | 11, 64-bit, kept up to date |
| Processor | 64-bit (x64), 2 cores | 4 cores |
| Memory | 4 GB | 8 GB (the app itself uses about 450 MB) |
| Free disk space | 3 GB | 15 GB on an SSD |
| Screen | 1024 × 700 | 1366 × 768 or larger |
| Backup drive | none | USB drive or synced folder, 16 GB or more |
| Internet | none in Local only mode | for Cloud mode and WhatsApp reminders |

- The app takes about 500 MB installed (the installer is 162 MB). Node.js, a browser and a database server are **not** needed.
- A busy gym adds about 30 MB of data a year. With backups that is about 0.6 GB after one year and 6 GB after ten.
- Installing for the current user needs no administrator rights.
- Windows 7 and 8, 32-bit Windows, macOS and Linux are not supported.
- Optional: a printer set up in Windows for receipts.

Speed and memory were measured on a fast desktop (i5-14400F, 32 GB). The minimum column is an estimate that has not been tried on such a PC.

To build the installer: Windows x64, Node.js 22 or newer, and internet for the first build.

## Local only

Default mode. Data stays in SQLite. On first run you choose the shared admin password.

```bash
npm install
npm run db:seed
npm run dev
```

Open [http://127.0.0.1:43127](http://127.0.0.1:43127) and choose a password. `db:seed` loads demo data and refuses to run on a database that already has members or sales (`-- --force` overrides it and deletes everything).

- Dev / repo data: `data/gym.sqlite`
- Windows install: `%APPDATA%\spring-club\data\gym.sqlite`
- Switch modes from the sidebar or **Settings** (owner / local admin)
- Change the local admin password from **Settings**. A saved password replaces `FORGE_ADMIN_PASSWORD`. There is no built-in default password.

Local mode does not need Turso, a cloud URL, or a network.

## Backups

The app saves a copy of the database once a day it is used, into `backups/` in the data folder, keeping 14 days and 6 months, in that folder and in the second one. Settings > Backups (owner) makes one on demand, downloads it, can copy each one to a second folder such as a USB drive, and restores a file in Local only mode (close and reopen the app to finish). A backup holds personal data and password hashes. The hosted database relies on Turso's own backups.

## Long-term use

On the day you install it at the gym:

1. Set a second backup folder on a USB drive or a synced folder (Settings > Backups). Without it, a failed disk loses everything.
2. Note the admin password somewhere safe.
3. Check that the PC's date, time and time zone are right: records are dated by its clock.

After that it looks after itself. It needs no network in Local only mode, moves to another port if its own is taken, restarts its server if it crashes, logs errors (see below), and warns on the dashboard when backups stop or the second copy fails. It does not update itself.

Measured with `npm run bench -- --years 1,10` (10 years: 6,000 members, 900,000 visits, a 275 MB database). Backups then take about 5.5 GB per folder.

### When something goes wrong

Logs are in `%APPDATA%\spring-club\logs`:

- `app.log` (and `app.old.log`): starts, server errors with the page they happened on, screen errors, crashes and restarts.
- `install.log`: each installation, and why one failed. An `installing` line with no `completed` line means it did not finish.

The owner can download them from Settings, and the app's error messages open the folder. An error screen shows a code that also appears in `app.log`. A log can contain member details, so send it only to someone you trust.

## Cloud

Cloud uses the same UI. Desk writes go to the local SQLite cache first, then an outbox syncs to the hosted database (last-write-wins). If the network is down, the desk keeps working and queues writes. Pages never wait for the network: the desk syncs in the background after each write, every minute, and when the connection returns. The server numbers every change, so a desk that reconnects late misses nothing. After a failed sync, automatic retries wait 1, 2, 5 and then 15 minutes; **Sync now** does not wait. A change the server refuses is listed in Settings. When updating, deploy the server before the desks.

1. In the desk app, choose **Cloud** (sidebar or Settings). You will be signed out.
2. Sign in with a gym user. With `SPRING_CLUB_CLOUD_URL` set, the desk signs in on the server; offline, accounts that have signed in on that PC before still work. Without a server URL, a new desk asks you to create the owner.
3. Watch sync status in the sidebar: synced / pending / error / offline.
4. Owners add desk users and reset desk passwords from **Settings**. Anyone signed in can change their own password.

### Roles

| Role | Can do |
| --- | --- |
| Local admin | Full desk, including mode switch and local password change |
| Cloud owner | Full desk, plan catalog, add desk users, reset desk passwords, switch mode on the desk |
| Cloud desk | Members, subscriptions, inventory, sell, payments, own password. Cannot switch mode, edit plans, or manage users |

The server checks every synced change against the signed-in role (`src/data/sync-policy.ts`), never sends password hashes, and binds `gym_id` to the session gym. A password or role change ends older sessions, and five failed sign-ins pause that account for 15 minutes.

Sync apply binds every payload `gym_id` to the signed-in session gym. `/api/cloud/status` and `/api/cloud/sync` require a cloud session cookie or Bearer token.

New members, plans, payments, stock, sales, and users get client-generated 48-bit integer ids so a desk PC and the hosted web app can insert while one side is offline without colliding on SQLite autoincrement values. Seed/demo rows keep small ids. Last-write-wins still applies when the same id is edited on both sides; there is no merge UI in this slice.

### Hosted database (Turso / libSQL)

Picked because it speaks SQLite, matching the local schema and `gym_id` rows.

| Variable | Purpose |
| --- | --- |
| `TURSO_DATABASE_URL` | Turso database URL (`libsql://…`) |
| `TURSO_AUTH_TOKEN` | Turso auth token |
| `SPRING_CLUB_HOSTED=1` | This process is the hosted web app (talks to the hosted DB) |
| `SPRING_CLUB_CLOUD_URL` | Desk sync target, e.g. `https://gym.example.com` |
| `SPRING_CLUB_SESSION_SECRET` | Signs sessions. Required on the hosted app; a desk generates its own. If you used to copy it to desks, change it on the server and delete it from their `cloud.env` |
| `SPRING_CLUB_OWNER_EMAIL` / `SPRING_CLUB_OWNER_PASSWORD` | Hosted app: first owner, used only when there are no accounts |
| `SPRING_CLUB_MODE` | Optional override: `local` or `cloud` |
| `FORGE_ADMIN_PASSWORD` | Optional local admin password, until one is saved in the app |

If `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` are missing, cloud mode uses a **mock hosted SQLite file** at `data/hosted.sqlite` (or `%APPDATA%\spring-club\data\hosted.sqlite`). The app still loads, login works, and the UI shows the fallback.

If `SPRING_CLUB_CLOUD_URL` is unset, the desk syncs in-process to that mock/hosted driver so you can try cloud mode without a second server.

### Hosted web

```bash
SPRING_CLUB_HOSTED=1 TURSO_DATABASE_URL=libsql://… TURSO_AUTH_TOKEN=… npm run build
SPRING_CLUB_HOSTED=1 TURSO_DATABASE_URL=libsql://… TURSO_AUTH_TOKEN=… npm start
```

The owner can open the gym in a browser. The desk installer stays the offline-capable client and syncs to `SPRING_CLUB_CLOUD_URL`. Set `SPRING_CLUB_SESSION_SECRET` on the hosted app only; the desk signs in there and keeps the token it receives.

## Windows installer

Build on a **Windows** PC (x64) with [Node.js 22+](https://nodejs.org/):

```bat
npm install
npm run dist:win
```

Installer output:

`dist-desktop\SpringClubAdmin-Setup-0.1.0.exe`

Install, then launch **Spring Club Admin** from the Start Menu or desktop shortcut.

- Data lives in `%APPDATA%\spring-club\data\gym.sqlite` (survives app updates)
- The first launch asks you to choose a password
- Local mode needs no browser or cloud account
- For cloud on the desk, set `SPRING_CLUB_CLOUD_URL` (and Turso vars on the hosted app) before launch, or write those keys into `%APPDATA%\spring-club\cloud.env` (see `electron/cloud.env.example`). Electron loads that file when the packaged server starts. Process env wins if both are set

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
| `npm run build` / `npm start` | Production web. `npm start` uses the same `data/` folder as `npm run dev`; `SPRING_CLUB_HOST`, `SPRING_CLUB_PORT` / `PORT` and `SPRING_CLUB_DATA_DIR` override the defaults |
| `npm test` | Tests, each on its own temporary database |
| `npm run bench` | Page timings against a large temporary database (run `npm run build` first) |
| `npm run bench -- --years 1,10` | Scalability: the same against years of data, with requests at once and backup times |
| `npm run desktop:build` | Next standalone + desktop bundle |
| `npm run electron:dev` | Electron window against `next dev` |
| `npm run electron:preview` | Electron + local production server |
| `npm run dist:win` | Windows NSIS installer → `dist-desktop/` |

## What’s included

- Dashboard: quick actions, today’s and this month’s income, net, expiring and expired subscriptions (renew in place), latest transactions, members by plan, best sellers, debts, newest members, low stock and a 7-day chart
- Names of members, plans, and products are capitalized
- Members: search as you type, filters by state, add/edit, profile with renew (confirmed, with price and new end date) / assign / freeze
- Payments: partial payments in USD or LBP, what each member owes, and the rate used on every payment. Deploy the server before updating the desks
- Refunds (sale or payment), net income and gross profit, and an owner-only activity log. Desk accounts may refund a sale of the same day
- Cash closing: expected against counted cash in USD and LBP, currency exchanges, owner-only reopening and a one-page printable summary
- CSV export (members, payments, sales, stock, ledger) for owners, and printable receipts for sales and payments
- Renewals: expiring and lapsed members, with a prepared WhatsApp message you send yourself (template in Settings)
- Plans: catalog with create / edit / deactivate
- Inventory: low stock first, quick + / − with a reason. Receiving stock can record what was paid: it becomes a stock expense, and cash comes out of that day's drawer. The owner can void a wrong one on Cash closing, and can edit a product's name, SKU, price, cost and low-stock level
- Sell (POS): product grid with search, cart, cash / card / transfer, total in USD and LBP
- Revenue: period presets, comparison with the previous period, date-range ledger
- Settings: gym, money, users, cloud and sync
- Find a member from any page with Ctrl/Cmd+K; works on phones

Dates follow the gym's clock (`settings.timezone`, default `Asia/Beirut`). A subscription is valid through its end date and then shows as expired. Frozen days are returned on unfreeze or renewal. Stock is the sum of its movements, so sales made on two devices both count; if that leaves it below zero the inventory page shows "Check stock".
