# 07. Payments and balances

**Goal:** accept partial payments, know who owes money, and record what was really handed over.

**Needs:** 03.

## Current state
- Assigning or renewing always records the full plan price as paid.
- `recordPaymentAction` exists, but no screen uses it.
- Renewing changes the end date and leaves no record of what was charged.
- LBP amounts are converted to USD cents, and the rate used is not kept.

## Data
- New table `charges`: `member_id`, `subscription_id` (optional), `amount_cents`, `note`, `charged_at`
- On `payments` and `sales`: `tendered_currency` (`USD` or `LBP`), `tendered_amount` (cents for USD, whole pounds for LBP), `usd_to_lbp_rate`. Nullable; old rows stay null, meaning unknown.

**Balance = charges - payments.** Positive means the member owes money, negative means credit.

**Backfill:** create one charge for every existing payment, same amount and date, id `2 ** 49 + payment.id`. Everyone starts at zero.

## Steps
1. `createMember`, `assignSubscription` and `renewSubscription` take `amountPaid`, currency and method. In one transaction they write a charge for the plan price and, if more than zero was paid, a payment.
2. The server calculates the USD amount from the tendered amount and the stored rate. Never trust an amount in cents from the browser.
3. LBP rounding: if the tendered amount equals the full price as displayed in LBP, record the exact USD price, so rounding never leaves a one-cent debt.
4. Renew and assign dialogs: price, amount paid (full by default), currency, method, remaining balance.
5. Member detail: balance at the top, a "Record payment" button, and one timeline of charges and payments.
6. Members list: "Owes money" filter. Dashboard: total owed.
7. Sell: choose method and currency.
8. Revenue stays **money received** (payments and sales). Charges are not income.
9. Split one sale between cash and card: not in this plan.

## Done when
- [ ] Tests: full, partial and zero payment, overpayment, LBP rounding, renewing with a balance
- [ ] After migrating a copy of the real database every balance is zero and revenue totals are unchanged
- [ ] Running the migration on both desk and server, then syncing, creates no duplicate charges
- [ ] Changing the exchange rate does not change past payments
