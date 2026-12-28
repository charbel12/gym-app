# Spring Club — Admin Console Design System

## Product
Spring Club gym admin for memberships, inventory, and revenue.

## Visual direction
Colors and gradients come from the gym's logo (`public/logo.png`): **gold into bronze, and graphite into black**, on warm white. Graphite sidebar with the logo mark on a white tile, 6px corners, no soft marketing cards. Gradients (`sc-gold`, `sc-stripe`, `sc-graphite`) are for the main action, the active page, the sidebar and thin accents. Dark mode is out of scope.

## Color roles
Defined in `src/app/globals.css`; components use the names, never color codes.

| Token | Value | Used for |
| --- | --- | --- |
| `ink` | `#100E0A` | Text, selected filter |
| `canvas` | `#F8F7F4` | Page background |
| `surface` | `#FFFFFF` | Panels, tables, inputs |
| `line` | `#E3E1DC` | Borders |
| `subtle` | `#5C5B57` | Secondary text |
| `brand` | `#FBC300` | The page's main action, the active page and accents |
| `brand-tint` | `#FDF2CC` | Selected row |
| `bronze` | `#7A5704` | The only gold that may be text on white |
| `silver` | `#8C8C8C` | Decoration only |
| `success` / `warning` / `danger` / `neutral` / `info` (+ `-tint`) | | Status, always with a word |

- Text on yellow is ink. Yellow is never a text color on white.
- One yellow button per view. Row actions and the top bar are secondary.
- Charts: brand for memberships, ink for retail, with a legend and a table view.

## Typography
Syne (600–700) for page titles and large numbers, DM Sans for the rest. `tabular-nums` for money and dates. Smallest text 12px.

## Layout
- Sidebar 208px, two groups: Front desk (Dashboard, Members, Sell, Classes, Renewals, Cash closing) and Manage (Plans, Inventory, Revenue, Settings). Bottom: sync, user, sign out.
- Top bar: member search (Ctrl/Cmd+K), USD/LBP, Add menu.
- Content up to 1400px. Under 768px: bottom bar (Dashboard, Members, Sell, Classes, More). Under 640px tables become cards. Touch targets 44px.
- Spacing steps 4, 8, 12, 16, 24. Use `start`/`end`, not `left`/`right`.

## Shared pieces (`src/components/`)
`Panel`, `StatCard`, `EmptyState`, `DataTable`, `MoneyText`, `StatusBadge`, `FormDialog`, `ConfirmDialog`, `form-fields` (select, payment method, error), `useAction` + `toast`.

- Every successful save shows a toast. Errors stay beside the form and keep what was typed: submit with `useAction`, not a form `action`.
- Anything that takes money shows the amount before doing it.
- Motion stays under 200ms and respects reduced motion.
