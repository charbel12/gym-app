# Forge — Gym Ops Console Design System

## Product
Forge is a single-gym admin console for memberships, inventory, and revenue. Desktop-first with a collapsible sidebar on mobile. Working brand: **Forge**.

## Visual direction
- Charcoal / near-black shell (`#0F1210`), crisp white content surfaces (`#FFFFFF`, `#F4F6F3`)
- Accent: electric lime `#B8F53A` for primary actions and active nav — energy without purple or terracotta clichés
- Secondary text: `#6B7368`; borders: `#E2E6DE`
- Status: active `#1F8A4C`, warning/expiring `#C47A12`, danger/expired `#C23B2A`, frozen `#3A6EA5`
- No multi-layer shadows, no glow, no rounded-full pills; use 8–10px radius on controls

## Typography
- Display / brand: **Syne** (600–700) — logo and page titles
- UI: **DM Sans** (400–600) — body, tables, forms
- Never Inter, Roboto, Arial, or system-ui as the primary face

## Layout
- Left sidebar ~240px: logo, nav (Dashboard, Members, Plans, Inventory, Sell, Revenue), footer gym name
- Main: page title + one primary action top-right; content below
- Tables are the default list pattern; cards only for KPI strips and interactive POS cart
- Dense but calm spacing: 16/24/32 rhythm

## Motion
- Sidebar active indicator slides (150ms)
- Table row hover background fade
- KPI / chart bars ease-in on first paint (~400ms)

## Components
- Primary button: lime fill, near-black text
- Secondary: white + border
- Inputs: 40px height, 8px radius, subtle border
- Badges: soft tint backgrounds matching status colors
- Empty states: short sentence + primary CTA
