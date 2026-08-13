# De Silva Mini Mart — V1 Implementation Plan

Online grocery / mini mart. Currency PHP (₱). Guest checkout, **Store Pickup only**. Two user types: guest customer and **admin** (no staff role).

## 1. Architecture

- **Frontend**: existing stack — TanStack Start + React 19 + TypeScript, Tailwind v4, shadcn/ui, TanStack Router/Query, React Hook Form + Zod, lucide-react, sonner toasts. No new packages; CSV parse/generate is hand-written.
- **Backend**: Lovable Cloud (Postgres, Auth, Storage, RLS). All privileged logic in TanStack `createServerFn` — no edge functions.
- **Reads**: public catalog through public server functions with a publishable-key client and narrow anon SELECT policies projecting safe columns only (**never `cost_price`**). Admin reads through `requireSupabaseAuth` + `has_role(auth.uid(),'admin')`.
- **Writes**: order placement, status changes, product/category CRUD, stock adjustments and CSV import all run server-side. The browser never supplies trusted price, total, stock or status.
- **Money**: integer centavos in the DB; `formatCurrency()` renders ₱ from `store_settings.currency`.
- **Branding**: the uploaded official De Silva Mini Mart logo is published to CDN storage and seeded as `store_settings.logo_url`, rendered via a `StoreLogo` component (header, footer, admin, order pages, favicon) — never recolored, cropped or redrawn. Store name is the text fallback. Palette derived from the logo: deep forest green primary, fresh green accent, orange highlight, warm off-white surface.

## 2. Route structure

Customer (public, SSR): `/` home · `/shop` · `/product/$slug` · `/categories` · `/category/$slug` · `/cart` · `/checkout` · `/order/$orderNumber` · `/order-lookup`.

Admin (gated): `/admin/login` (public) · `/admin` dashboard · `/admin/orders` (+ detail) · `/admin/products` · `/admin/categories` · `/admin/inventory` · `/admin/import-export` · `/admin/settings`. All under the `_authenticated` layout; every admin server fn re-checks the admin role.

## 3. Database schema (one migration)

- `profiles` — id (=auth.users, cascade), full_name, email, created_at
- `user_roles` — user_id, role `app_role` enum (**only** `'admin'`), unique(user_id, role) + `has_role(_user_id, _role)` security-definer function
- `categories` — id, name, slug unique, sort_order, is_active, created_at
- `products` — id, name, slug unique, sku unique, barcode, category_id → categories, description, price, cost_price, stock_qty (>=0 check), unit, image_url, is_active, created_at, updated_at
- `orders` — id, order_number unique (`DSM-YYYYMMDD-####`), access_token unique (unguessable, `gen_random_bytes`-derived, generated at creation), customer_name, mobile, email, notes, fulfillment_method (`'pickup'`), status `order_status` enum (pending/confirmed/preparing/ready/completed/cancelled), subtotal, total, cancelled_at, idempotency_key unique, created_at
- `order_items` — id, order_id → orders (cascade), product_id → products (SET NULL) + snapshots product_name, sku, unit, unit_price, quantity, line_total
- `order_status_history` — id, order_id, status, note, changed_by, created_at
- `inventory_adjustments` — id, product_id, change_qty, reason enum(order/cancel/manual/import), order_id, created_by, note, created_at
- `store_settings` — single row split into public fields (store_name "De Silva Mini Mart", logo_url, description, phone, email, pickup_instructions, currency "PHP") and admin-only fields (low_stock_threshold 5, plus any future internal config). The storefront never needs the threshold — low-stock badges are admin-only — so it is not part of the public projection.
- `order_counters` — order_date (PK), last_seq — the atomic per-day counter behind order numbers

Indexes: products(category_id, is_active), products(slug), products(sku), products(barcode), text search on product name; orders(status, created_at desc), orders(order_number), orders(mobile); order_items(order_id); inventory_adjustments(product_id, created_at desc).

Each `CREATE TABLE` is followed by explicit GRANTs, then RLS enable, then policies.

## 4. RLS / security

- `categories`, `products`: `SELECT TO anon, authenticated` limited to active rows; server fns project safe columns so `cost_price` never leaves the server (§7). All writes `TO authenticated USING has_role(auth.uid(),'admin')`.
- `store_settings`: **no broad anon SELECT on the table.** Public storefront data comes from one public server function that returns only store_name, logo_url, description, phone, email, pickup_instructions and currency. Admin-only fields (low_stock_threshold and any future internal config) are readable only by admins. Writes are admin-only.
- `orders`, `order_items`, `order_status_history`, `inventory_adjustments`, `order_counters`, `profiles`, `user_roles`: **no anon access at all**; admin-only via `has_role`. `access_token` and `idempotency_key` are never returned to any client, admin UI included.
- Guests place orders through one public server function that validates, re-prices and inserts server-side after its own checks — no direct anon insert policy.
- **Secure order access (two paths only):**
  - **Token** — a high-entropy `access_token` (≥256 bits, `gen_random_bytes`, base64url) is generated server-side at order creation and returned once. The confirmation link is `/order/$orderNumber?t=<token>`; the server fn looks the order up by token, and additionally requires the token to belong to that order number. Constant-time comparison, no partial matches.
  - **Order number + mobile** — `/order-lookup` requires both; the mobile must match the value stored at checkout exactly (normalized PH format on both sides).
  - **The order number alone is never sufficient.** Visiting `/order/$orderNumber` without a valid token redirects to `/order-lookup` and asks for the mobile number.
  - Both paths return exactly one order or nothing — no listing, no ranges, no "nearest match", and identical generic failure messaging so a wrong token and a nonexistent order are indistinguishable. Lookup attempts are rate-limited server-side per IP to blunt brute force.
  - Customer-facing order payloads expose only: order number, status, customer name, items with snapshot name/unit/quantity/unit price/line total, subtotal, total, pickup method, pickup instructions, created date/time. Never cost price, internal ids, tokens, mobile in full, or admin notes.
- Zod schemas shared between forms and server functions (name, PH mobile format, optional email, notes length, quantity bounds, token format).
- Route guards are UX only; authorization lives in policies + server functions.

## 4a. Admin account provisioning

- **Exactly one role exists: `admin`.** The `app_role` enum has a single value; no staff, employee, manager or moderator role is created now or reserved for later. User types are Guest Customer and Admin, nothing else.
- No public admin signup route, no self-registration, no first-user promotion, no client-callable "make me admin" path.
- The initial admin is provisioned by the project owner: the auth user is created for the owner's email, and the matching `user_roles` row (`role = 'admin'`) is inserted by a privileged setup step under the owner's control — never by app code reachable from the browser.
- `user_roles` has **no INSERT/UPDATE/DELETE policy for `anon` or `authenticated`**; role grants require the service role. Nothing in the app can escalate a session to admin.
- Every admin server function re-checks `has_role(auth.uid(),'admin')` before doing work, independent of any route guard.

## 5. Storage

Buckets `product-images` (public read, admin write) and `store-assets` (logo; public read, admin write). Admin uploads images from the product form and the logo from Settings; type/size validated. Products without an image get a neutral in-app placeholder — no third-party image URLs for seed data.

## 6. Customer experience

Home (logo, nav, search, categories, featured + popular products, Store Pickup notice, cart button, Shop Now, footer) → Shop (grid, search, category filter, sorting, availability) → Product detail (image, description, price, unit, stock, quantity stepper capped at stock) → Cart (local-storage persisted; quantities, unit price, line subtotal, remove, total) → Checkout (name, mobile, optional email, optional notes; "Pickup Method: Store Pickup", no address; order summary; Place Order) → Confirmation `/order/$orderNumber` (order number, name, items, total, pickup method, date/time, status, pickup instructions, and "Please wait for the store to confirm that your order is ready for pickup"). `/order-lookup` re-opens an order with order number + mobile. Out-of-stock items are not purchasable. Mobile-first: sticky cart bar, large touch targets, simple nav; scales to tablet/desktop.

Reusable components: StoreLogo, ProductCard, ProductGrid, QuantityStepper, PriceTag, CategoryChip, StatusBadge, OrderSummary, SearchBar, AdminTable, ConfirmDialog, EmptyState.

## 7. Admin experience

- **Login** — email/password sign-in only. **No admin signup, no self-service registration, no "first user becomes admin".** The initial admin is created by the project owner through a controlled setup step (see §4a); afterwards `/admin/login` is plain authentication. A signed-in user without the `admin` role gets no admin access and is signed out of the admin area.
- **Dashboard** — total orders, pending, confirmed, ready for pickup, completed, total products, low-stock count, recent orders.
- **Orders** — list (number, customer, mobile, total, pickup, date/time, status) + detail with items and status changer; cancellation restores stock; every change writes history.
- **Products** — create/edit/activate/deactivate/soft-delete, image upload, price, cost price, stock, category, SKU, barcode, unit, description.
- **Categories** — create, edit, activate/deactivate, delete (blocked while products reference it).
- **Inventory** — product, SKU, current stock, Low Stock flag, active status, manual adjustment with reason and note.
- **Import / Export** — see §9.
- **Settings** — store name, logo, description, phone, email, pickup instructions, currency, low-stock threshold.

## 8. Inventory logic

Stock deduction happens inside the order server function as a conditional atomic update (`stock_qty = stock_qty - qty WHERE stock_qty >= qty`); a zero-row result aborts the whole order in one transaction, so concurrent buyers on the last unit cannot oversell and stock never goes negative. Cancellation writes compensating `+qty` adjustments with reason `cancel`. Manual admin adjustments log reason `manual`; import-driven changes log `import`. Every movement is a row in `inventory_adjustments`. Stock ≤ 0 disables Add to Cart; stock ≤ threshold (default 5) shows "Low Stock".

## 9. CSV / Excel import & export

Columns both ways: `SKU, Barcode, Product Name, Description, Category, Price, Cost Price, Stock Quantity, Unit, Active`. "Download Sample CSV Template" emits the header row.

Import: upload → parse → validate → preview table with per-row outcome and highlighted errors → admin confirms (including confirming creation of unknown categories) → import valid rows only → summary of Imported / Updated / Skipped / Failed with row-level messages. Validation: name and SKU required; price, cost price and stock numeric and non-negative; valid unit; duplicate SKUs inside the file detected; existing SKU updates, new SKU inserts. Invalid rows are never written.

Export: UTF-8 with BOM, CRLF, RFC-quoted fields so files open cleanly in Excel; SKU and barcode always included. Order export added if it fits the phase. The UI states plainly: **manual CSV/Excel interoperability with Loyverse, not live synchronization**.

## 10. Order system

**Placement** — validate customer input → reload products → reject inactive/out-of-stock/over-stock lines → recompute unit prices, subtotal and total from the DB → allocate the order number → generate `access_token` → insert order → insert snapshot items → deduct stock atomically → write inventory adjustments → write the first status history row (`pending`) → return order number + token. Duplicate submissions are stopped by the unique `idempotency_key` plus a disabled submit button. Snapshots keep historical orders unchanged when products are later edited.

**Order numbering (concurrency-safe)** — `DSM-YYYYMMDD-####`, allocated by a security-definer SQL function that does a single atomic upsert on `order_counters`:
`INSERT INTO order_counters(order_date,last_seq) VALUES (current_date,1) ON CONFLICT (order_date) DO UPDATE SET last_seq = order_counters.last_seq + 1 RETURNING last_seq`, formatted to four digits. The row lock serializes concurrent inserts, and `order_number` also carries a UNIQUE constraint as a backstop. Two simultaneous orders can never receive the same number; no client-side or read-then-write counting.

**Status transitions (validated server-side)** — one transition table is the single source of truth:

```text
pending   -> confirmed | cancelled
confirmed -> preparing | cancelled
preparing -> ready     | cancelled
ready     -> completed | cancelled
completed -> (terminal)
cancelled -> (terminal)
```

The change-status server function loads the order `FOR UPDATE`, checks that `(current, next)` is in the table, and rejects anything else — `pending → completed`, `completed → cancelled`, `cancelled → completed`, or any repeat of the current status — with a clear error and no writes. Admin UI only offers legal next states, but the server is the enforcement point. Every accepted transition writes an `order_status_history` row (status, note, changed_by, timestamp) in the same transaction.

**Cancellation (idempotent, restock exactly once)** — cancellation runs in one transaction: lock the order row, verify the current status is one of pending/confirmed/preparing/ready; if it is already `cancelled`, `completed`, or otherwise ineligible, reject immediately with **no inventory change**. Otherwise, in order: set status to `cancelled` and stamp `cancelled_at` with a guarded update (`WHERE status <> 'cancelled'`) — a zero-row result means another request won the race and this one aborts; restore each line's exact quantity from the `order_items` snapshot; write one `inventory_adjustments` row per line with reason `cancel` and the `order_id`; write the `order_status_history` row. Because `cancelled` is terminal and the status guard plus the row lock are inside the same transaction, no order can be cancelled or restocked twice. A safety net check confirms no prior `cancel` adjustment exists for the order before restocking.

## 11. Security review

| Risk | Mitigation |
| --- | --- |
| Cost price leaking to customers | Never in any public projection: storefront, product pages, cart, checkout, order confirmation, order lookup, CSV the customer can reach. Admin-authenticated reads and admin CSV export only |
| Client-tampered prices/totals/stock | Everything recomputed server-side from the DB |
| Order enumeration | Order number alone never works; access needs the unguessable token or order number + matching mobile. Single-row response, generic errors, rate limiting |
| Guessed/leaked order links | ≥256-bit token, constant-time compare, token bound to its order number, never logged or listed |
| Oversell / negative stock | Conditional atomic decrement + CHECK constraint inside one transaction |
| Double restock on cancel | Terminal `cancelled` status + row lock + guarded status update + prior-adjustment check, all in one transaction |
| Invalid status jumps | Server-side transition table; illegal pairs rejected with no writes |
| Duplicate order numbers | Atomic per-day counter upsert + UNIQUE constraint |
| Duplicate orders | Unique idempotency key + disabled submit |
| Privilege escalation | Single `admin` role in a separate table with a security-definer `has_role()`; never on profiles; no client-reachable role writes; no public admin signup and no first-user promotion |
| Unauthorized admin access | RLS + in-function role checks; route guards are UX only |
| Over-exposed settings | Public store settings limited to the seven public fields; internal config stays admin-only |
| Malicious uploads / input | Zod validation, file type and size limits, admin-only write policies |
| Leaked internals | Friendly customer-facing errors; technical detail stays in server logs |

## 12. Implementation phases

1. **Foundation** — enable Cloud; one migration (schema, GRANTs, RLS, `has_role`, storage buckets/policies, store settings, 7 categories, ~30 sample products); logo asset; admin auth + gate.
2. **Storefront** — branding/design system, layout shell, mobile nav + sticky cart, home, shop, categories, product detail, search.
3. **Cart & checkout** — cart hook/page, pickup checkout, place-order server function, confirmation and order lookup.
4. **Admin core** — dashboard, orders list/detail with status changes, products CRUD with image upload, categories.
5. **Inventory & CSV** — inventory page with manual adjustments and low-stock flag, import (template, validate, preview, confirm, result) and export.
6. **QA** — full acceptance pass (§13), responsiveness, loading/empty/error/success states, build verification.

Each phase ends with a regression check of the phases before it.

## 13. Testing plan

Guest checkout end to end; stock validation (zero stock, over-order, quantity cap); concurrent orders on the last unit; duplicate-submit prevention; CSV import (valid, invalid, duplicate SKU, unknown category, update vs insert); CSV export opened in Excel; mobile/tablet/desktop responsiveness.

Security-specific cases:
- `/order/$orderNumber` with **no** token → no order data, redirected to lookup.
- Wrong/edited token, and a valid token paired with a different order number → rejected, generic error.
- Order lookup with a wrong mobile → rejected; correct pair → exactly that one order.
- Sequential order-number probing returns nothing useful.
- Cancel the same order twice (including two concurrent requests) → one cancellation, stock restored exactly once, one set of `cancel` adjustments.
- Cancel a completed order, and every illegal transition (`pending → completed`, `completed → cancelled`, `cancelled → completed`) → rejected, no inventory or history writes.
- Two simultaneous checkouts → distinct order numbers.
- Anon RLS probes on orders, order_items, status history, adjustments, order_counters, user_roles → denied; anon product/settings reads never include `cost_price` or admin-only settings.
- Signed-out and signed-in non-admin users blocked from `/admin/*` and from every admin server fn; no path exists for a user to grant themselves the admin role.

## 14. V1 scope check

**Included**: guest shopping, guest checkout, Store Pickup, product catalog, search, categories, cart, orders, order status, inventory, CSV/Excel import, CSV/Excel export, admin dashboard, admin product management, admin category management, admin inventory management, admin order management, admin settings, product image storage, the official De Silva Mini Mart logo.

**Not included** (explicitly not built): delivery, online payment, customer accounts, customer registration, staff role, staff dashboard, direct Loyverse API integration, multi-store management, loyalty system.

## 15. Questions / decisions

1. Admin account: give me the email address for the initial admin — I will provision that single account through the controlled setup step (no signup flow, no first-user promotion).
2. Real store details for Settings (phone, email, pickup instructions) — provide now, or seed placeholders you edit later in Admin Settings?
