# Backlog

Ideas without a detailed plan. Write one before starting.

## Features
- **Arabic and RTL:** translate the interface, mirror the layout. Easier once plan 05 uses `start`/`end` spacing.
- **Member portal:** QR code, bookings, balance, renewals. Needs its own sign-in and a security review.
- **Retention report:** members with no visit in 14 days, renewal rate, new and lost members. Needs plan 11.
- **Coach pay:** commission per class or sale. Needs plans 08 and 12.
- **Automatic messages:** WhatsApp Business API or SMS. Has a cost and needs member consent.
- **Several branches:** `currentGymId()` always returns 1 today, so this touches every query, session and the closing ids in plan 09.
- **Leads and trial visits**, member photos, family plans, discounts and vouchers.
- **Suppliers and purchase orders** for stock.
- **Hardware:** camera scanning, receipt printer, cash drawer, door access.
- **Desktop auto-update** and a signed installer, so Windows does not warn users.

## Technical
- Numbered migrations with a version table, instead of `CREATE IF NOT EXISTS` plus `ALTERS`.
- Continuous integration for tests, lint and build, and a Windows build job.
- Remove unused dependencies: check whether `lucide-react` (two files) can use Font Awesome instead.

## Found while implementing
Add unrelated problems here, with the file and a short description.

- `next.config.ts`: the build traces `data/` into `.next/standalone/data`, so build output holds a copy of the gym database. `desktop:prepare` removes it and `npm start` ignores it. Add `outputFileTracingExcludes`.
- `src/data/sync.ts` (`syncDesk`): a desk that switches to cloud mode uploads its older rows only if it has written nothing before its first sync; otherwise they stay local and a server row with the same id replaces them.
- `src/data/sync.ts`: deleted rows are not put in the change log, so a deletion never reaches other devices. Nothing deletes business rows today.
- `src/components/ui/{card,select,tabs}.tsx`: no longer imported anywhere.
- Reminders use one message for both upcoming and lapsed members ("ends on …"); a separate one for expired would read better.
- A refund the server rejects stays on the desk that made it (listed under Settings) and its stock movement is kept; correcting it is manual.
- A day's closing id is its date alone, so a second gym in the same database would collide; include the gym id before there is a second gym.
- `tests/reliability.test.ts`: on Windows the suite reports EPERM when removing its temporary folder, though every test passes.
- Receipts print through the browser's print window; direct receipt-printer support is not built.
- Check-in by camera and member self-service are not built.
- Members cannot book for themselves.
- A changed desk app could sync a booking with its credit flag cleared; the server checks duplicates and roles, not the cancellation window.
