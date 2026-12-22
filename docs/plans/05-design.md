# 05. Design: layout, colors and UX

**Goal:** a faster, clearer front desk that still looks like Spring Club. Black, white and yellow stay; this improves the system instead of replacing the brand.

Read `.superdesign/design-system.md` first and update it at the end. For a different visual direction, agree on mockups of Dashboard, Members and Sell before writing code.

## What is wrong today
- Yellow means too many things: main action, active page, selected row, "active" status, and warnings.
- The sidebar mixes navigation with storage mode, currency, exchange rate and coaches.
- The income chart lists retail in black, but every bar is solid yellow. Small days are drawn at a minimum of 8% height, so $0 looks like income.
- Expiring members on the dashboard are not clickable.
- Sell is one long list with no search. Tapping a cart line removes one, which is not obvious. Every sale is recorded as cash.
- Renew charges the member immediately, as cash, with no confirmation, and its errors are not shown.
- Success is mostly silent, and every page has the same skeleton.
- Colors are written directly in components (`#fff8d6`, `#f7f7f7`, `#1a1a1a`).

## Steps

Each phase can ship alone.

### Phase A: colors and tokens
Define these in `globals.css` and replace hard-coded values.

| Role | Value | Used for |
| --- | --- | --- |
| Ink | `#0A0A0A` | Text, sidebar |
| Canvas | `#FAFAF8` | Page background, so white panels stand out |
| Surface | `#FFFFFF` | Panels, tables, inputs |
| Line | `#E5E5E5` | Borders |
| Muted text | `#5C5C5C` | Secondary text |
| Brand | `#F5C400` | **Only** the main action and the active page |
| Brand tint | `#FFF8D6` | Selected row |
| Success | `#166534` on `#DCFCE7` | Active, paid, in stock |
| Warning | `#92400E` on `#FEF3C7` | Expiring, low stock |
| Danger | `#991B1B` on `#FEE2E2` | Expired, failed, owes money |
| Neutral | `#3F3F46` on `#F4F4F5` | No plan, inactive |
| Info | `#1E40AF` on `#DBEAFE` | Frozen, paused |

- Text on yellow is always ink. Yellow is never used for text on white; its contrast is too low.
- Status always has a word, never color alone.
- Radius 6px everywhere. Spacing steps: 4, 8, 12, 16, 24.
- Syne for page titles and large numbers, DM Sans for the rest. Use `tabular-nums` for money and dates so columns line up.
- Smallest text 12px; the sidebar currently goes down to 10px.
- Dark mode is out of scope, but tokens make it possible later.

### Phase B: shared pieces
In `src/components/`: `Panel`, `StatCard`, `EmptyState`, `Toast`, `ConfirmDialog`, `DataTable` and `MoneyText`, then use them on every page.
- Toasts announce through `aria-live`. Use them for every successful save.
- Errors stay beside the form and keep what was typed.
- Replace the plain `<select>` styling repeated in each form with one component.

### Phase C: layout
- **Sidebar, two groups:** *Front desk* (Dashboard, Members, Sell) and *Manage* (Plans, Inventory, Revenue, Settings).
- Sidebar bottom: small sync indicator, signed-in user, sign out. Move storage mode, exchange rate and coaches to Settings. Keep a small USD/LBP switch in the top bar.
- **Top bar:** search for members from any page (`Ctrl/Cmd+K`), plus an "Add" menu for member, sale and product.
- **Width:** limit content to about 1400px. Test at 1280x840, the desktop window's default size, and at its 960px minimum.
- **Phone:** bottom bar with Dashboard, Members, Sell and More. Tables become cards under 640px. Touch targets at least 44px.
- Share one navigation list between `app-sidebar.tsx` and `mobile-nav.tsx`.

### Phase D: pages
- **Dashboard:** lead with what needs action: expiring, expired this week, low stock. Each row opens the member or product, and offers Renew where it applies. Make the chart stacked (yellow for memberships, ink for retail) with day labels, true zeros and values available by keyboard, not only on hover. Read the `dataviz` skill first if available.
- **Members:** search as you type (250 ms delay), filters for Active, Expiring, Expired, Frozen and No plan with counts. Show phone and days left. Keep list and detail side by side on wide screens; on narrow ones the row opens the full page.
- **Member detail:** header with name, status, days left and phone, then the main action. Renew opens a dialog showing the price, payment method and new end date before confirming.
- **Sell:** product grid with search. Cart lines get minus, quantity, plus and remove. Choose cash, card or transfer. Show the total in USD and LBP. Product buttons at the stock limit look disabled. Keep the cart visible while scrolling.
- **Inventory:** low stock first, filter, quick +/- with a reason.
- **Revenue:** presets for Today, This week, This month and Last month. Compare with the previous period.
- **Settings:** sections for Gym, Money, Users and Cloud and sync.
- **Login:** gym name from settings, clear errors, show/hide password.

### Phase E: finish
- A skeleton per page that matches its layout, so nothing jumps.
- Visible focus on every control, labels on icon buttons, focus returned after dialogs.
- Keep motion under 200 ms and respect reduced-motion.
- Use `start`/`end` spacing instead of `left`/`right`, to prepare for Arabic.

## Done when
- [ ] No color codes remain in `src/components` or `src/app` outside `globals.css`
- [ ] Text contrast is at least 4.5:1, checked with a tool
- [ ] Add a member, renew and complete a sale using only the keyboard
- [ ] Screenshots of every page at 375, 960, 1280 and 1600px, before and after, sent to the user for approval
- [ ] `npm run bench` still meets the plan 01 limits
