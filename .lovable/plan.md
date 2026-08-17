# UI Foundation — App-Style De Silva Mini Mart

Frontend only. No migrations, no schema changes, no backend rewrites, no OTP/PIN/printer logic. Existing server functions, RPCs and order flow stay untouched.

## 1. App shell (customer)

Rework `StoreShell` into a mobile/tablet-first app frame:
- Compact top bar: logo + store name, search icon, no marketing banner clutter.
- Fixed bottom tab bar: **Shop | Orders | Cart | Account** with icons, active state, and a cart count badge (reusing the existing badge animation).
- Content area gets bottom padding so the tab bar never covers it.
- Tablet: same tab bar, wider content container; no separate desktop design.
- Ordering comes first: no hero sections, banners, promo blocks or marketing copy. The home tab goes straight to the product menu. The footer shrinks to a minimal line (or is dropped on ordering screens); About stays reachable but gets no extra work beyond keeping it functional.

## 2. Compact product menu

Rewrite `ProductCard` presentation:
- Phone (`list` variant): one row per product — thumbnail image, name, price, and an Add / quantity stepper on the right. Row dividers, one tap = +1.
- Tablet (`grid` variant): denser multi-column tiles (3–4 columns) with image, name, price, add control.
- Only image, name, price, add/quantity are shown. No SKU, barcode, stock, cost, or technical fields (the public catalog already omits them).
- Shop page keeps search, category filter, sort, list/grid toggle and the 500-item batching; adds a sticky "View Basket · ₱total" bar above the tab bar when the cart is non-empty.
- Placeholder graphic when `image_url` is null.

## 3. SAKADA price presentation

- When the catalog marks a product as SAKADA-priced (`is_sakada_price` already returned by `get_catalog`), show struck-through regular price next to the active price plus a SAKADA badge.
- No prices are invented client-side; if the backend returns no SAKADA data, only the normal price renders. A single clearly labelled "demo" example appears solely on the SAKADA status card in Account, not in the catalog.

## 4. Account section

Restructure `/account` into a list-style app menu: Profile, My Store, SAKADA Status, Security, Settings, Sign Out.
- Profile and My Store point at existing pages/data.
- "Add Store" form UI (Store Name, Store Address, Contact Number, Business Type, Notes) rendered as the store application layout. Business Type and Notes are UI-only fields marked as not yet saved; existing store application submission is left as-is.
- Security and Settings are placeholder sections describing upcoming mobile/PIN sign-in.

## 5. Admin app UI

Retitle to **De Silva Mini Mart — Admin** and make it terminal-like:
- Dashboard becomes an order-processing screen: incoming/Pending orders dominate the screen, then Preparing, Ready, and a small stat strip below.
- Order cards show order number, store name, customer name, SAKADA/Regular badge, item count, total, date/time.
- Visual workflow strip: Pending → Accept → Preparing → Order Finished → Order Ready. Only existing backend statuses and existing status-update calls are used; "Order Finished" renders as a UI-only label/action mapped onto an existing status — no new statuses or transitions are created.
- Top-level admin nav reduced to Orders + Settings/Menu; everything else (products, SAKADA, customers, admin access, printer) lives only inside Settings/Menu.

## 6. Admin settings menu

New grouped settings/menu screen linking existing pages and adding placeholder cards:
- Product Management: Add / Edit Product, Import Excel, Export Excel (existing routes).
- SAKADA Management: Applications, Approved Stores, Suspended Stores (filtered views of the existing stores page).
- Customers & Stores: Customers (placeholder), Stores (existing).
- Admin Access: authorized admin email (existing), authorized admin mobile, add/remove, activate/deactivate — UI placeholders where no backend exists.
- Printer: Printer Settings, Auto Print, Test Print, Reprint — disabled placeholders.

## Technical notes

- Files touched: `src/components/store/StoreShell.tsx`, `ProductCard.tsx`, new `BottomNav`/`SakadaPrice`/`QtyStepper` components, `src/routes/shop.tsx`, `cart.tsx`, `orders.tsx`, `_authenticated/account.*`, `_authenticated/admin.tsx`, `admin.index.tsx`, plus a new `admin.menu.tsx` route.
- All colors via existing theme tokens; branding and logo unchanged.
- Placeholder-only controls are visibly marked "coming soon" and disabled so nothing implies working functionality.
