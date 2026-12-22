# 12. Class booking

**Goal:** schedule classes, book members, and use the class credits stored on plans.

**Needs:** 11 (credits).

## Data
- `coaches`: `name`, `phone`, `active`. Backfill from `settings.coaches`, which is text split by `|`; ids must be the same on every device (`2 ** 49 + position`).
- `class_types`: `name`, `duration_minutes`, `capacity`, `color`, `active`
- `class_sessions`: `class_type_id`, `coach_id`, `starts_at` (UTC), `ends_at`, `capacity`, `cancelled_at`
- `bookings`: `session_id`, `member_id`, `subscription_id`, `status` (`booked`, `waitlist`, `attended`, `no_show`, `cancelled`), `credit_used`, `booked_at`. One active booking per member and session.

## Decisions for the owner before starting
Defaults, used if there is no other answer:

| Question | Default |
| --- | --- |
| When is a credit used? | When booking |
| Until when is cancelling free? | 4 hours before |
| Does a no-show lose the credit? | Yes |
| Can members with no credits book? | Only with a staff override |

## Rules
- A class credit is used by **either** the booking or the check-in, never both. If a member has a booking today, check-in marks it attended and uses no further credit.
- Credits left = `credits_total` minus credits used by check-ins and bookings. Extend the plan 11 function; do not write a second one.
- The subscription must be valid on the day of the **class**, not only today.
- Check capacity inside the transaction. Two offline desks can still overbook; show "Over capacity" and let staff decide.
- When a place opens, the first person on the waitlist is suggested. Staff confirm.

## Steps
1. Manage coaches and class types (owner).
2. Weekly schedule: week view on wide screens, day list on phones. "Repeat weekly for N weeks" creates separate sessions, at the same **local** time across clock changes.
3. Session panel: booked, waitlist, places left, add a member, mark attendance.
4. Cancelling a session returns every credit and lists the members to contact through WhatsApp (plan 06).
5. Member detail: upcoming classes and credits left. Dashboard: today's classes.
6. Members booking for themselves: backlog.

## Done when
- [ ] Tests: last place, waitlist, late and early cancel, no-show, cancelled class, clock change, no double credit
- [ ] A class booked beyond the membership's end date is refused with a clear message
- [ ] Permissions and sync rules cover every new table
