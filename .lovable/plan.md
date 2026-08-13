# Online Grocery Store — Implementation Plan

## 1. Current project assessment

Fresh TanStack Start + React 19 + TypeScript template. Tailwind v4 (`src/styles.css`), shadcn/ui components already in `src/components/ui`, lucide-react, react-hook-form + zod, TanStack Query installed. Only a placeholder home route exists. No backend yet — Lovable Cloud (Supabase: auth, Postgres, RLS, storage) must be enabled in Phase 1. No extra packages are required for the MVP.

## 2. Architecture

- Storefront routes are public and server-rendered for SEO; account/checkout/admin live under the auth gate (`_authenticated/`), admin additionally role-gated.
- Reads of public catalog data go through the browser/publishable client with narrow public read policies.
- All money-, stock-, and payment-critical writes go through server functions (`*.functions.ts`), never trusting client-supplied prices or fees: order placement, delivery-fee calculation, payment verification, stock adjustment.
- Cart is DB-backed per user (persistent across devices); guests use local storage and merge on login.
- Currency handled by a single `formatCurrency()` helper + settings-driven code, defaulting to PHP ₱; all amounts stored as integer centavos to avoid float errors.

## 3. Database schema (Phase 1 migration)

- `profiles` — id (= auth.users), full_name, email, phone, avatar_url
- `user_roles` — user_id, role enum('admin','customer'); separate table + `has_role()` security-definer function (never a role column on profiles)
- `categories` — name, slug (unique), image_url, sort_order, is_active
- `brands` — name, slug (unique)
- `products` — name, slug (unique), sku (unique), description, category_id, brand_id, unit_label, price, sale_price, stock_qty, min_stock, is_active, image_url
- `product_images` — product_id, url, sort_order
- `addresses` — user_id, full_name, phone, city, district, street, building, apartment, instructions, lat, lng, is_default
- `carts` / `cart_items` — cart per user (unique user_id), item unique(cart_id, product_id), qty
- `orders` — order_number (unique), user_id, status enum, payment_status enum, payment_method enum, subtotal, discount, delivery_fee, total, address snapshot (jsonb), distance_km, placed_at, idempotency_key (unique)
- `order_items` — order_id, product_id (nullable, ON DELETE SET NULL), plus **snapshots**: product_name, sku, unit_label, unit_price, qty, line_total
- `payments` — order_id, method, status, amount, reference_number, receipt_path, verified_by, verified_at, rejection_reason
- `order_status_history` — order_id, status, note, created_at (drives the tracking timeline)
- `inventory_transactions` — product_id, change_qty, reason ('order','restock','adjustment','cancel'), order_id, created_by
- `delivery_zones` — name/city, min_order, max_order, delivery_fee, radius_km, is_active
- `store_settings`, `payment_settings` — single-row settings tables (store name/logo/contact/lat/lng/currency/timezone; bank + GCash + COD config)
- `notifications` — user_id, title, body, read_at

Relationships: profiles 1–N addresses/orders/cart; category 1–N products; brand 1–N products; order 1–N order_items, 1–1 payment, 1–N status history; product 1–N inventory_transactions.

Indexes: products(category_id, is_active), products(slug), full-text/trigram index on product name for search, orders(user_id, created_at desc), orders(status), orders(payment_status), order_items(order_id), cart_items(cart_id), addresses(user_id).

Every `CREATE TABLE` in the migration is followed by explicit GRANTs, then RLS enable, then policies.

## 4. Order data integrity

`order_items` never joins to `products` for display: name, sku, unit, unit price, qty and line total are copied at placement time. Editing or deactivating a product later leaves historical orders untouched. Products are soft-deleted (`is_active = false`), never hard-deleted.

## 5. RLS / security strategy

- `profiles`, `addresses`, `carts`, `cart_items`, `orders`, `order_items`, `payments`, `notifications`: SELECT/INSERT/UPDATE only where `auth.uid()` owns the row (order children scoped via their parent order).
- Customers may INSERT a payment receipt and reference, but **cannot** update `payments.status` — status transitions to Verified/Rejected/Collected happen only in an admin-only server function that re-checks `has_role(auth.uid(),'admin')`.
- `products`, `categories`, `brands`, `delivery_zones`, `store_settings` (non-secret fields), `payment_settings` (display fields): public SELECT for active rows; INSERT/UPDATE/DELETE admin-only.
- `inventory_transactions`, `user_roles` writes, all admin reads of other users' orders: admin-only via `has_role()`.
- Admin UI route gating is cosmetic; the real enforcement is RLS + server-side role checks on every mutation.

## 6. Storage buckets

- `product-images`, `store-assets` (logo, GCash QR), `avatars` — public read, admin (or self, for avatars) write.
- `payment-receipts` — **private**. Path prefix `{user_id}/{order_id}/…`; policies allow the owning customer and admins only. Receipts are viewed via short-lived signed URLs generated in a server function after an ownership/role check.

## 7. Customer page structure

`/` home (logo, search, categories, featured, best sellers, discounted, free-delivery banner, footer) · `/categories` · `/category/$slug` · `/products` (grid + search, category filter, price sort, in-stock and discount filters) · `/product/$slug` · `/cart` · `/checkout` · `/order/$orderNumber` (tracking timeline) · `/auth` · `/account` (profile) · `/account/addresses` · `/account/orders`.
Mobile-first with a bottom nav (Home, Categories, Cart, Orders, Account); desktop gets a header nav. Shared components: ProductCard, ProductGrid, QuantityStepper, PriceTag, CategoryChip, EmptyState, StatusBadge, AddressForm/Card, OrderSummary — reused across storefront and admin to save credits.

## 8. Admin page structure

`/admin` dashboard (today's orders, pending orders, pending payment verifications, today's sales, total sales, low-stock, out-of-stock) · `/admin/orders` + `/admin/orders/$id` (status changes, payment verify/reject/mark collected) · `/admin/products` (+ form) · `/admin/inventory` · `/admin/categories` · `/admin/customers` · `/admin/settings` (store, payment, delivery zones).

## 9. Payment flow

Bank Transfer / GCash: order is created with payment_status `Pending` → customer sees the admin-configured bank or GCash details (name, number, IBAN, QR, instructions) → submits amount, reference number and receipt image to the private bucket → status `Receipt Uploaded` → admin reviews in `/admin/orders/$id` and calls the admin server function to set `Verified` or `Rejected` (rejection reason required; customer can re-upload).
COD: no upload; payment_status `Pending Collection` → admin marks `Collected` after delivery. `Refunded` is admin-only.
The `payments` table already carries `method` + provider fields, so an automated gateway can later write the same row without schema change.

## 10. Delivery calculation flow

Server function computes the fee at checkout and again at order placement (client values are never trusted):
1. Haversine distance between admin-configured store lat/lng and the address lat/lng (no paid map API in MVP).
2. Rule A — subtotal ≥ ₱1,000 **and** distance ≤ 2 km → fee ₱0, banner "🎉 FREE DELIVERY!"; below threshold shows the dynamic "Add ₱X more to unlock FREE DELIVERY within 2 KM."
3. Rule B — matching active `delivery_zones` row (city + min/max order + radius) supplies the configured fee; default seeded row is City, min ₱2,000, max ₱4,000, admin-set fee.
4. Otherwise a default flat fee from settings.
Address coordinates in MVP: a simple map-less "pin your location" step using the browser geolocation API plus manual lat/lng fallback; upgradeable to a map picker or geocoding API later without schema change.

## 11. Order flow

Checkout: address → delivery calculation → payment method → review → place. Placement runs in one server function: re-validate cart, re-price from DB, re-check stock, recompute delivery, insert order + items + payment + inventory transactions, decrement stock, clear the cart, write the first status history row. A client-generated `idempotency_key` unique constraint plus a disabled submit button prevents duplicate orders. Statuses: Pending → Confirmed → Preparing → Ready for Delivery → Out for Delivery → Delivered (or Cancelled), rendered as a timestamped timeline from `order_status_history`. Cancelling restocks via compensating inventory transactions.

## 12. Inventory flow

Stock status derives from `stock_qty` vs `min_stock` (In Stock / Low Stock / Out of Stock). Every change writes an `inventory_transactions` row for traceability. Add-to-cart and checkout both validate available stock; placement re-validates server-side and fails cleanly if an item ran out.

## 13. Implementation phases (credit-efficient)

1. **Foundation** — enable Cloud; one migration for the full schema + grants + RLS + roles + seed (categories, settings, delivery zone, sample products); auth pages, profile trigger, admin gate.
2. **Storefront** — layout shell + bottom nav, home, categories, product listing/search/filters, product details.
3. **Shopping** — cart (DB-backed) + addresses + checkout skeleton.
4. **Delivery & payment** — delivery calculation function, free-delivery banner, bank/GCash/COD UI, receipt upload to private bucket.
5. **Orders** — placement server function, order confirmation, tracking timeline, order history.
6. **Admin** — dashboard, orders + payment verification, products, inventory, categories, settings.
7. **QA** — RLS/storage policy review, validation, error and loading states, mobile pass, build check.

Phases 1–5 are the launchable core; Phase 6 is required before real trading.

## 14. Dependencies

None beyond what is installed (React, TS, Tailwind v4, shadcn/ui, lucide-react, TanStack Query/Router, react-hook-form, zod, sonner). No map SDK, no payment SDK in the MVP.

## 15. Risks

- Manual payment verification is an operational bottleneck — mitigated with a clear admin queue.
- Address coordinate accuracy without a map picker; mitigated by geolocation + admin override on the order.
- Stock race conditions on concurrent orders — mitigated by server-side re-validation and atomic decrements.
- Receipt privacy — enforced by private bucket + signed URLs, never public links.
- Rounding errors — avoided with integer centavos.

## 16. Credit efficiency

One large migration instead of many; a small shared component library reused by storefront and admin; shadcn primitives untouched; one settings pattern for store/payment/delivery; no animations, no analytics, no extra pages beyond the list above; deferred features (loyalty, referrals, AI recommendations, complex promos, multi-vendor, automated gateways, rider app, GPS, chat) are out of scope but the schema leaves room for them.

## 17. To clarify before building

1. Store address / coordinates and store name, logo, contact details for seeding settings.
2. The actual City delivery fee for ₱2,000–₱4,000 orders, and the default fee for orders that match no rule.
3. Real bank and GCash account details (or placeholders for now, edited later in admin settings).
4. Whether the initial product catalog should be seeded with sample products or left empty for you to add via admin.
