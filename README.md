# Spring Club — Gym Admin

Gym admin for a single club: **members**, **subscription plans**, **inventory**, **retail sales**, and **revenue**.

Primary delivery is a **Windows desktop installer** (runs fully offline with local SQLite). The same codebase can still run in a browser for development.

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
- Default password: `forge-admin`
- No browser or cloud account required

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

Open [http://127.0.0.1:43127](http://127.0.0.1:43127) and sign in with `forge-admin`.

## Stack

- Next.js (App Router) + TypeScript + Tailwind + shadcn/ui
- SQLite via Drizzle — local file, no cloud DB required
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

## Optional cloud hosting

If you still want a hosted URL: deploy the Next app to a Node host (or Vercel + Turso). Set `FORGE_ADMIN_PASSWORD`. Native `better-sqlite3` needs a Node server unless you switch the Drizzle driver to Turso/libSQL.
