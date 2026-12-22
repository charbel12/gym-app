# 11. Check-in

**Goal:** a member is checked in within two seconds, and the desk sees at once if they may enter.

**Needs:** 03 (membership state), 05.

## Data
- `members.check_in_code`: random, 10 characters without lookalikes, unique per gym. Do not use the row id. Generate codes for existing members **on the server** in cloud mode, so devices do not create different ones.
- `check_ins`: `member_id`, `subscription_id`, `result` (`allowed`, `override`), `reason`, `credit_used`, `created_by`, `checked_in_at`
- `subscriptions.credits_total` (nullable, null means unlimited): copied from the plan on assign, increased on renew. Backfill from the plan.

## Rules
- Allowed when a subscription is valid today, not frozen, and has credits left.
- Credits left = `credits_total` minus the check-ins that used one. Calculate it; do not store it.
- A second check-in within 2 hours shows "Already checked in" and uses no credit.
- Staff can override with a reason. Overrides use no credit and are logged.
- Two offline devices can both use the last credit. Accept it and show the negative number.

## Steps
1. `/check-in` page: one large input that always has focus. A USB scanner types the code and presses Enter; staff can type a name or phone instead.
2. Result fills the panel: green "Welcome", amber "Expires in 3 days" or "Owes $20" (if plan 07 is done), red "Expired" with a Renew button. Always words as well as color, with an optional sound.
3. Reset after 4 seconds, ready for the next person. Ignore an identical scan within 3 seconds.
4. Member card: QR of the code (`qrcode` package, made on the server), printable, plus "New code" for a lost card. The old code stops working.
5. Member detail: last visits and visits this month. Dashboard: check-ins today and busiest hours.
6. Add it to the *Front desk* group and the phone navigation.
7. Camera scanning and member self-service: backlog.

## Done when
- [ ] Tests: valid, last day, expired, frozen, no credits, repeat, override, old code
- [ ] Under 100 ms on the server with 2,000 members and 100,000 check-ins (add an index and extend the benchmark)
- [ ] Works offline on a cloud desk and syncs later
- [ ] Tried with a real USB scanner. If none is available, say so
