# 06. Renewals and WhatsApp reminders

**Goal:** the desk contacts expiring members in one click each.

**Needs:** 03 (calculated expiry), 05 (navigation and shared pieces).

## Scope
The app opens WhatsApp with a prepared message, and a person presses Send. No automatic sending and no WhatsApp Business API; both are in the backlog.

## Data
- `settings.reminder_template`, text. Default: `Hi {name}, your {plan} membership at {gym} ends on {date}. Reply here to renew.`
- `settings.default_country_code`, text, default `961`
- New table `reminders`: `member_id`, `subscription_id`, `channel`, `created_by`, `created_at`

## Steps
1. **Phone numbers:** `src/lib/phone.ts`, `toWhatsAppNumber(raw, countryCode)`, returning digits or null.
   - Starts with `+` or `00`: international, use its digits
   - Starts with `0`: drop the 0 and add the country code
   - Already starts with the country code and is long enough: keep
   - Otherwise add the country code
   - Fewer than 10 or more than 15 digits: null
   - Test `+961 3 123 456`, `03 123456`, `70/123456`, `0096170123456`, blank and text
2. **Page `/renewals`:** tabs for Next 7 days, Next 30 days, and Expired in the last 30 days. Columns: member, plan, end date, days left, last reminded. Paginate.
3. **Actions per row:** Renew (the plan 05 dialog) and WhatsApp.
4. **WhatsApp button:** an `https://wa.me/<number>?text=<encoded>` link opened in a new tab. In the desktop app `setWindowOpenHandler` opens it in the real browser. Record the reminder on click and show "Opened today", not "Sent", because the app cannot know. Disable it with a reason when the number is not usable.
5. **Settings:** template editor with a live preview. Unknown placeholders give an error.
6. Link the dashboard's expiring card to this page.

## Done when
- [ ] Phone and template tests pass, including Arabic text, emoji, `&` and line breaks
- [ ] A renewed member leaves the list immediately
- [ ] The link opens from both the browser and the desktop app
- [ ] Reminders sync, and a desk user can create them
