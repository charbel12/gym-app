# 08. Refunds, expenses and audit log

**Goal:** correct mistakes without deleting history, see real profit, and know who did what.

**Needs:** 07.

## Data
- `refunds`: `source_type` (`sale` or `payment`), `source_id`, `amount_cents`, `method`, tendered fields as in plan 07, `reason`, `created_by`, `refunded_at`
- `refund_items`: `refund_id`, `sale_item_id`, `quantity`, `restocked`
- `expenses`: `category`, `description`, `amount_cents`, `method`, tendered fields, `spent_at`, `created_by`, `voided_at`
- `products.cost_cents` (nullable) and `sale_items.unit_cost_cents` (nullable, copied at the time of sale)
- `audit_log`: `actor_email`, `actor_role`, `action`, `entity`, `entity_id`, `summary`, `created_at`

## Rules
- Sales and payments are never edited or deleted.
- A refund counts on the day it happens, so closed days do not change.
- Total refunds can never exceed the original. Check inside the transaction.
- Owners can refund. Desk users can refund a sale made the same day. Enforce this in the action **and** the sync policy.
- Refunding a payment raises the member's balance. The dialog offers "Also cancel this charge", which adds a negative charge, and "Cancel subscription".

## Steps
1. Refund a sale from Revenue: choose items and quantities, return to stock or not (adds a `stock_moves` row).
2. Refund a payment from member detail.
3. `/expenses` page: add, list, filter by category and date. Categories: Rent, Salaries, Utilities, Equipment, Stock, Other. Correct a mistake by voiding, not deleting.
4. Revenue becomes Income, Refunds, Expenses and Net. Gross profit on retail is shown only for items with a known cost, and says how many have none. Buying stock is an expense **and** a product cost, so never subtract both in one figure.
5. `audit(tx, actor, ...)`, called inside each mutation's transaction: money, plans, stock, users, settings, mode changes and sign-ins. Pass the actor into mutations. Never log passwords or tokens.
6. Settings > Activity (owner only): filter by person, action and date.
7. In sync, the server sets the actor from the session, not from the payload.

## Done when
- [ ] Tests: partial refunds, refunding twice, two refunds at once, restock or not, permissions
- [ ] A refund today leaves yesterday's totals unchanged
- [ ] Every mutation writes one log entry, and a rolled-back one writes none
- [ ] The log cannot be changed or deleted from the app or by sync
