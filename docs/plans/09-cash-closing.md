# 09. End-of-day cash closing

**Goal:** count the drawer in USD and LBP and see any difference.

**Needs:** 07 (tendered currency) and 08 (refunds and expenses).

## Data
Table `day_closings`: `business_date`, `opening_usd_cents`, `opening_lbp`, `expected_usd_cents`, `expected_lbp`, `counted_usd_cents`, `counted_lbp`, `note`, `closed_by`, `closed_at`, `reopened_at`.

One closing per gym and date. Use the date as the id (`20261222`) so two devices closing the same day produce one row, not two. This works because each database holds a single gym; revisit it if that changes.

## Expected cash, for each currency
Opening + cash sales + cash payments - cash refunds - cash expenses, by gym day (plan 03) and by **tendered** currency. Card and transfer are listed but not counted.

Old rows with no tendered currency count as USD, with a visible note.

## Steps
1. `/closing` page: opening amounts (yesterday's count by default), a list of what makes up the expected amount, then counted amounts.
2. The person enters the count **before** seeing the difference.
3. Change given in the other currency: a "Currency exchange" entry that moves an amount between the two drawers at the stored rate.
4. A difference above $1 or its LBP value needs a note.
5. After closing, a cash entry for that date marks the closing "Changed after closing" and shows the new difference. Offline desks can upload late, so do not block it.
6. Only the owner can reopen. Log it.
7. History with differences highlighted, and a printable summary.
8. In cloud mode, warn before closing if changes are still waiting to sync.

## Done when
- [ ] Tests: both currencies, refunds, expenses, exchange, a sale at 00:30, late sync
- [ ] Two devices closing the same day end with one closing
- [ ] The printed summary fits one A4 page
