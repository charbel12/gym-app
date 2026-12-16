# Spring Club — Gym Admin

Free-hostable web app for a single gym to manage **members**, **subscription plans**, **inventory**, **retail sales**, and **revenue**.

## Design mockups

Static HTML mockups (Spring Club black/white/yellow system) live in:

- [`.superdesign/design-system.md`](.superdesign/design-system.md)
- [`.superdesign/tmp/forge-dashboard.html`](.superdesign/tmp/forge-dashboard.html)
- [`.superdesign/tmp/forge-members.html`](.superdesign/tmp/forge-members.html)
- [`.superdesign/tmp/forge-inventory-pos-revenue.html`](.superdesign/tmp/forge-inventory-pos-revenue.html)

Open those HTML files in a browser, or use the running app (same look).

## Stack

- Next.js (App Router) + TypeScript + Tailwind + shadcn/ui
- SQLite via Drizzle (`data/gym.sqlite`) — **$0** locally, no cloud secrets required
- Simple admin password session (`FORGE_ADMIN_PASSWORD`, default `forge-admin`)
- Display currency switcher: **USD / LBP** with editable LBP-per-USD rate (amounts stored as USD cents)

## Run locally

```bash
npm install
npm run db:seed
npm run dev
```

Open [http://127.0.0.1:43127](http://127.0.0.1:43127) and sign in with `forge-admin`.

## Free hosting

| Piece | Free path |
| --- | --- |
| App | [Vercel](https://vercel.com) hobby (or similar) |
| DB | Keep SQLite for a single always-on Node host, **or** move to [Turso](https://turso.tech) free libSQL when deploying serverless |
| Auth secret | Set `FORGE_ADMIN_PASSWORD` in the host env |

Native `better-sqlite3` needs a Node server (or a long-lived container). On Vercel serverless, switch the Drizzle driver to Turso/libSQL — the schema stays the same.

## Scripts

- `npm run dev` — dev server on `127.0.0.1:43127`
- `npm run db:seed` — reset demo Spring Club data
- `npm run build` / `npm start` — production

## What’s included

- Dashboard: active members, expiring soon, today’s income, low stock, 7-day income bars
- Members: search, create/edit, detail with assign / renew / freeze
- Plans: catalog + live subscription list
- Inventory: products, low-stock badges, stock adjustments
- Sell (POS): cart checkout that decrements stock and posts retail revenue
- Revenue: date-range ledger for memberships + retail
