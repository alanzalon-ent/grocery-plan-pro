# De Silva Mini Mart — V1 Implementation Plan (Store Pickup)

V1 scope change from the previous plan: **no delivery, no online payment, no customer accounts.** Ordering is Store Pickup only, checkout is guest-based, and Loyverse interop is handled through CSV/Excel import & export (no API). Delivery, payments, accounts and Loyverse API stay out of the schema's way but are not built.

## 1. Current project assessment

Fresh TanStack Start + React 19 + TypeScript template. Tailwind v4, shadcn/ui, lucide-react, TanStack Query/Router, react-hook-form + zod, sonner installed. Only the placeholder home route exists. Backend: enable Lovable Cloud (Postgres + auth + storage + RLS) in Phase 1. No extra packages needed — CSV parsing/generation is written by hand (small, dependency-free, Excel-compatible: comma-delimited, CRLF, quoted fields, UTF-8 BOM so ₱ and accents open correctly in Excel).

## 2. Architecture

- Public SSR storefront (no login required to browse or order); `/admin/*` behind the auth gate plus a `has_role(auth.uid(),'admin')` check.
- Catalog reads: public server functions / publishable client with narrow public SELECT policies exposing only safe columns (**cost_price is never sent to the storefront**).
- Cart lives in local storage (no accounts in V1), with a `useCart` hook; server re-prices and re-checks stock at order placement.
- Order placement, status changes, product CRUD, stock adjustments and CSV import all run in server functions — client never supplies trusted prices, totals, stock or status.
- Money stored as integer centavos; `formatCurrency()` reads currency from store settings (default PHP ₱).
- Branding (name, logo, description, contact, pickup instructions, low-stock threshold) comes from `store_settings` at runtime, seeded with "De Silva Mini Mart"; the store name is the text fallback if no logo is set.
- **Official logo**: the uploaded De Silva Mini Mart circular badge logo is published as-is to the CDN and used as the seeded `logo_url`, rendered through a `StoreLogo` component (header, footer, admin, order pages, favicon). Never recolored, redrawn, cropped or distorted; the palette is derived from it — deep forest green primary, fresh green accent, orange highlight, warm off-white background. Admin Settings can replace it later.

## 3. Database schema (one Phase 1 migration)

- `profiles` — id (= auth.users), full_name, email, created_at  (admin users only in V1)
- `user_roles` — user_id, role enum('admin') — the only role in V1; separate table + `has_role(auth.uid(),'admin')` security-definer function
- `categories` — name, slug (unique), sort_order, is_active
- `products` — name, slug (unique), sku (unique), barcode, category_id, description, price, cost_price, stock_qty, unit, image_url, is_active, timestamps
- `orders` — id (uuid PK), order_number (unique, `DSM-YYYYMMDD-####`), customer_name, mobile, email (nullable), notes, fulfillment_method ('pickup'), status enum, subtotal, total, idempotency_key (unique), created_at
- `order_items` — order_id, product_id (nullable, ON DELETE SET NULL) + **snapshots**: product_name, sku, unit, unit_price, qty, line_total
- `order_status_history` — order_id, status, note, changed_by, created_at
- `inventory_adjustments` — product_id, change_qty, reason ('order','cancel','manual','import'), order_id, created_by, note, created_at
- `store_settings` — single row: store_name, logo_url, description, phone, email, pickup_instructions, currency, low_stock_threshold

Relationships: category 1–N products; order 1–N order_items and 1–N status history; product 1–N inventory_adjustments; order_items snapshot products so historical orders never change when a product is edited later. Products are soft-deleted (`is_active=false`) when referenced by orders.

Indexes: products(category_id, is_active), products(slug), products(sku unique), products(barcode), trigram/text index on product name, orders(status, created_at desc), orders(order_number), order_items(order_id).

Each `CREATE TABLE` is followed by explicit GRANTs, then RLS enable, then policies.

## 4. RLS / security

- `products`, `categories`, `store_settings`: public SELECT of active rows only, through views/column projections that exclude `cost_price`; all writes admin-only.
- `orders`, `order_items`, `order_status_history`, `inventory_adjustments`: **no anon access at all.** Guests create orders through a public server function that validates input, re-prices from the DB, and inserts with elevated privileges after its own checks. Order lookup requires order number **plus** the mobile number used at checkout, served by a server function that returns only that order — no enumeration, no listing.
- Admin reads/writes of orders, products, inventory and settings require `has_role()` server-side; route gating is UX only.
- **Only two audiences exist: guest customers and admins.** No staff role, staff permissions, staff UI or staff-specific logic anywhere. Every admin read/write (orders, products, categories, inventory, import/export, settings) is gated by `has_role(auth.uid(),'admin')` in RLS policies and re-checked inside server functions; `/admin/*` route guards are a UX layer only, never the security boundary.
- Validation: zod schemas shared between the form and the server function (name, mobile format, optional email, notes length, quantities).

## 5. Storage

- `product-images` and `store-assets` (logo) — public read, admin write. Product images uploaded by admin; a neutral placeholder renders when a product has no image. Seeded sample images are uploaded to storage, not linked to third-party URLs.

## 6. Customer pages

- `/` Home — logo/name, nav, search, categories, featured products, popular products, product cards, cart button, **Store Pickup notice**, footer, "Shop Now" CTA.
- `/shop` — product grid with search, category filter, price range (if practical), sorting, availability, add to cart.
- `/product/$slug` — image, name, description, price, unit, availability, quantity selector capped at stock, add to cart.
- `/categories` and `/category/$slug` — category browsing.
- `/cart` — items, quantity controls, unit price, line subtotal, remove, total, checkout CTA.
- `/checkout` — name, mobile, optional email, order notes; "Pickup Method: Store Pickup" (no address); order summary; Place Order.
- `/order/$orderNumber` — Order Confirmed: order number, customer name, items, total, pickup method, date/time, current status, and "Please wait for the store to confirm that your order is ready for pickup." Status reflects admin changes on refresh.
- Mobile-first: sticky cart button, large touch targets, simple nav, responsive cards; tablet/desktop layouts scale up.

Reusable components: StoreLogo, ProductCard, ProductGrid, QuantityStepper, PriceTag, CategoryChip, StatusBadge, EmptyState, OrderSummary, SearchBar, AdminTable, ConfirmDialog.

## 7. Admin pages (`/admin`, "De Silva Mini Mart Admin")

- **Dashboard** — cards: total orders, pending, confirmed, ready for pickup, completed, total products, low-stock products; plus recent orders list.
- **Orders** — list with order number, customer, mobile, total, pickup method, date/time, status; detail view with items and a status changer (Pending → Confirmed → Preparing → Ready for Pickup → Completed, or Cancelled); every change writes status history.
- **Products** — create/edit/enable/disable/delete (soft-delete when referenced), all fields incl. SKU, barcode, cost price, unit, image upload.
- **Categories** — create, edit, delete (blocked or reassigned when products reference it).
- **Inventory** — product, SKU, current stock, low-stock indicator, active flag, manual stock adjustment with reason logged to `inventory_adjustments`.
- **Import / Export** — see below.
- **Settings** — store name, logo, description, contact number, email, pickup instructions, currency, low-stock threshold.
- `/admin/login` for admin sign-in; unauthenticated users and signed-in users without the admin role are redirected out and blocked server-side.

## 8. Order & inventory flow

Place Order (single server function): validate customer fields → re-load products → reject inactive/out-of-stock/over-stock lines → re-price and recompute totals from the DB → generate `DSM-YYYYMMDD-####` via a per-day server-side sequence → insert order + snapshot items + first status history → **deduct stock atomically** (no negative stock) and log `inventory_adjustments` → return the order number. Duplicate clicks blocked by an `idempotency_key` unique constraint plus a disabled submit button. Cancelling an order restores stock via compensating adjustments. Stock ≤ 0 disables Add to Cart; low-stock badge uses the configurable threshold (default 5).

## 9. CSV / Excel import

Admin uploads a CSV with columns: SKU, Barcode, Product Name, Description, Category, Price, Cost Price, Stock Quantity, Unit, Active. A "Download Sample CSV Template" button emits the same header row.
Parse client-side, validate server-side: required fields present, product name non-empty, numeric and non-negative price/cost/stock, valid unit, duplicate SKU detection within the file and against the DB, unknown categories flagged (with an option to create them). A **preview table** shows per-row outcome before committing; invalid rows are never imported. Existing SKUs update in place, new SKUs insert. Result summary: imported / updated / skipped / failed, with row-level error messages. Stock changes from an import are logged as `inventory_adjustments` with reason `import`.

## 10. CSV / Excel export

Products export with the identical column set (UTF-8 BOM, CRLF, quoted fields) so the file round-trips Loyverse → CSV → De Silva Mini Mart → CSV → Loyverse. Orders export (order number, date, customer, mobile, status, total, item lines) added if it fits the phase. SKU and barcode are always carried for future POS sync. The UI states clearly that this is manual CSV interop, **not** a live Loyverse sync.

## 11. Implementation phases

1. **Foundation** — enable Cloud; one migration (schema + grants + RLS + `has_role()` + storage buckets/policies + store settings + 7 seed categories + ~30 sample products); admin auth + admin gate.
2. **Storefront** — branding/layout shell, mobile nav + sticky cart, home, shop, categories, product details.
3. **Cart & checkout** — cart hook and page, pickup checkout, place-order server function, order confirmation + status lookup.
4. **Admin core** — dashboard, orders list/detail with status changes, products CRUD with image upload, categories.
5. **Inventory & CSV** — inventory page with manual adjustments and low-stock threshold, import (template, validate, preview, result) and export.
6. **QA** — RLS and admin-route testing, input validation, stock edge cases (zero stock, over-order, cancel restock), duplicate-order test, mobile/tablet/desktop pass, error and loading states, build verification, and the end-to-end flow: browse → cart → pickup checkout → order created → admin status update → customer sees updated status.

## 12. Risks & notes

- Guest orders have no account, so the confirmation link (order number + mobile) is the only way back to an order — the confirmation page makes that explicit.
- CSV encoding: Excel needs the BOM; category names must match exactly or be created during import.
- Concurrent orders on the last unit — resolved by server-side re-validation and atomic decrements.
- Deleting a product used by past orders is prevented in favour of deactivation, preserving history.

## 13. Decisions locked for V1

1. Order lookup form (order number + mobile) ships on the confirmation page; it returns only the single matching order.
2. Unknown categories in a CSV import may be created, but only after explicit admin confirmation in the preview step.
3. Seed ~30 realistic sample mini-mart products across the 7 categories as test data, replaceable later via CSV import.
4. Logo: use the uploaded official logo as-is if provided; otherwise the store name renders as text fallback, replaceable in Admin Settings.

Every phase ends with a regression pass on the previously completed phases, closing with the full V1 acceptance flow (browse → cart → pickup checkout → order → admin status updates → customer sees status; plus cancel-restock, product create, CSV import/export, order lookup and security checks).
