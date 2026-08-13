# De Silva Mini Mart — Implementation Plan (Revised)

Official store identity: **De Silva Mini Mart** (online grocery / mini mart, PHP ₱). Used across storefront, checkout, order confirmation, receipts, admin, page titles, and seed data. Everything not yet provided is seeded as "TO BE CONFIGURED" and editable from the Admin Dashboard — no source changes required later.

## 1. Current project assessment

Fresh TanStack Start + React 19 + TypeScript template. Tailwind v4, shadcn/ui, lucide-react, TanStack Query/Router, react-hook-form + zod, sonner already installed. Only a placeholder home route exists; no backend yet — Lovable Cloud (Supabase: auth, Postgres, RLS, storage) is enabled in Phase 1. **No extra packages needed.**

## 2. Architecture

- Public SSR storefront; account/checkout under the auth gate (`_authenticated/`); admin additionally role-gated by `has_role()`.
- Public catalog reads via publishable client + narrow public read policies.
- All money-, stock-, and payment-critical work runs in server functions: pricing, delivery-fee calculation, order placement, payment verification, stock movement. Client-supplied prices, fees, totals, stock and payment status are never trusted.
- Cart is DB-backed per user; guest cart in local storage, merged on login.
- Amounts stored as integer centavos; a single `formatCurrency()` helper reads the currency from store settings (default PHP ₱), so another currency is a settings change.
- Branding comes from `store_settings` at runtime (name, logo, description, contact) with "De Silva Mini Mart" as the seeded default and the store name as the logo fallback — never hard-coded in components.

## 3. Database schema (one Phase 1 migration)

- `profiles` — id (= auth.users), full_name, email, phone, avatar_url
- `user_roles` — user_id, role enum('admin','customer'); separate table + `has_role()` security-definer function (never a role column on profiles)
- `categories` — name, slug (unique), image_url, sort_order, is_active
- `brands` — name, slug (unique)
- `products` — name, slug (unique), sku (unique), description, category_id, brand_id, unit_label, price, sale_price, stock_qty, min_stock, is_active, image_url
- `product_images` — product_id, url, sort_order
- `addresses` — user_id, full_name, phone, city, district, street, building, apartment, instructions, lat, lng, is_default
- `carts` / `cart_items` — one cart per user; unique(cart_id, product_id)
- `orders` — id (uuid PK), order_number (unique, customer-facing only), user_id, status, payment_status, payment_method, subtotal, discount, delivery_fee, total, address snapshot (jsonb), distance_km, delivery_rule_applied, idempotency_key (unique), placed_at
- `order_items` — order_id, product_id (nullable, ON DELETE SET NULL) + **snapshots**: product_name, sku, unit_label, unit_price, qty, line_total
- `payments` — order_id, method, status, amount, reference_number, receipt_path, verified_by, verified_at, rejection_reason
- `order_status_history` — order_id, status, note, created_at
- `inventory_transactions` — product_id, change_qty, reason ('order','restock','adjustment','cancel'), order_id, created_by
- `delivery_zones` — name/city, min_order, max_order, delivery_fee, radius_km, is_active
- `store_settings`, `payment_settings`, `delivery_settings` — single-row settings tables
- `notifications` — user_id, title, body, read_at

Relationships: profile 1–N addresses/orders/notifications, 1–1 cart; category 1–N products; brand 1–N products; order 1–N order_items, 1–1 payment, 1–N status history; product 1–N inventory_transactions.

Indexes: products(category_id, is_active), products(slug), trigram/full-text index on product name, orders(user_id, created_at desc), orders(status), orders(payment_status), order_items(order_id), cart_items(cart_id), addresses(user_id). Unique: product slug/sku, category slug, order_number, idempotency_key, one default address per user.

Every `CREATE TABLE` is followed by explicit GRANTs, then RLS enable, then policies.

## 4. Seed data (development only)

- **Store settings**: name "De Silva Mini Mart", description "Online Grocery / Mini Mart", currency PHP ₱, timezone Asia/Manila, logo empty (placeholder mark using the store name), address / city / latitude / longitude = "TO BE CONFIGURED". The provided Google Maps link is treated as a reference only — no coordinates are invented or hard-coded; the owner sets them in Admin → Store Settings.
- **Payment settings**: bank name, account name, account number, IBAN, GCash name, GCash number, GCash QR = "TO BE CONFIGURED", with the stated default instruction texts. COD enabled by default, with optional min/max order fields.
- **Delivery settings**: free-delivery minimum ₱1,000, free radius 2 KM; City zone seeded active with min ₱2,000, max ₱4,000, fee and radius to be set by admin; default delivery fee configurable.
- **Catalog**: 13 categories as listed, a handful of brands, and 30–50 realistic sample grocery products with name, SKU, category, brand where applicable, description, unit, PHP pricing, sale price on some, stock, min stock, image and active status. Images are uploaded into the Supabase `product-images` bucket during seeding so the app never depends on third-party URLs. Clearly development data; admin replaces it with the real catalog.

## 5. Order data integrity

`order_items` never joins `products` for display — name, sku, unit, unit price, qty and line total are snapshotted at placement. Products are soft-deleted (`is_active=false`), never hard-deleted, so history stays intact.

## 6. RLS / security strategy

- `profiles`, `addresses`, `carts`, `cart_items`, `orders`, `order_items`, `payments`, `notifications`: access only where `auth.uid()` owns the row (children scoped through their parent).
- Customers may upload a receipt + reference number, but cannot update `payments.status`; transitions to Verified / Rejected / Collected / Refunded happen only in admin server functions that re-check `has_role(auth.uid(),'admin')`.
- Customers cannot insert or update `user_roles` — role grants are admin-only.
- `products`, `categories`, `brands`, `delivery_zones`, and the display fields of `store_settings` / `payment_settings`: public SELECT for active rows; writes admin-only.
- `inventory_transactions`, other users' orders, all settings writes: admin-only.
- Admin route gating is UX; RLS + server-side role checks are the security boundary.

## 7. Storage buckets

- `product-images`, `store-assets` (logo, GCash QR), `avatars` — public read; admin write (self-write for avatars).
- `payment-receipts` — **private**, paths `{user_id}/{order_id}/…`. Owning customer and admins only; viewed through short-lived signed URLs issued by a server function after an ownership/role check. No public URLs ever.

## 8. Customer pages

`/` (welcome to De Silva Mini Mart: search, categories, featured, best sellers, discounted, free-delivery banner, footer) · `/categories` · `/category/$slug` · `/products` (search, category filter, price sort, in-stock and discount filters) · `/product/$slug` · `/cart` · `/checkout` ("De Silva Mini Mart Checkout") · `/order/$orderNumber` (confirmation "Thank you for shopping at De Silva Mini Mart!" + tracking timeline) · `/auth` · `/account`, `/account/addresses`, `/account/orders`.
Mobile-first with bottom nav (Home, Categories, Cart, Orders, Account); desktop header nav. Page title: "De Silva Mini Mart — Online Grocery" with per-route titles/descriptions.
Shared components reused by storefront and admin: ProductCard, ProductGrid, QuantityStepper, PriceTag, CategoryChip, StatusBadge, EmptyState, AddressForm/Card, OrderSummary, StoreLogo (logo or name fallback).

## 9. Admin pages ("De Silva Mini Mart Admin")

`/admin` dashboard (today's orders, pending orders, pending payment verifications, today's sales, total sales, low stock, out of stock) · `/admin/orders` + `/admin/orders/$id` · `/admin/products` (+ form, image upload) · `/admin/categories` · `/admin/inventory` · `/admin/customers` · `/admin/settings/store` · `/admin/settings/payments` · `/admin/settings/delivery`.

## 10. Payment flow

Bank Transfer / GCash: order created with payment_status `Pending` → customer sees admin-configured bank or GCash details from settings → uploads receipt + amount + reference number → `Receipt Uploaded` → admin opens the order, views the signed-URL receipt, checks reference and amount, then `Verified` or `Rejected` (reason required). The customer sees the rejection reason and can upload a corrected receipt.
COD: enabled by default, no upload; `Pending Collection` → admin marks `Collected` after delivery. `Refunded` is admin-only.
The `payments` table carries method/provider fields, so an automated gateway can be added later without schema change.

## 11. Delivery calculation (server-side, recomputed at checkout and at placement)

Haversine distance between admin-configured store lat/lng and the address lat/lng — no paid map API.
1. **Free delivery** — subtotal ≥ ₱1,000 AND distance ≤ 2 KM → ₱0. Banner: "🎉 FREE DELIVERY! Spend ₱1,000 or more and get FREE DELIVERY within 2 KM."; below threshold the dynamic "Add ₱X more to unlock FREE DELIVERY within 2 KM." updates as the cart changes.
2. **City delivery** — matching active `delivery_zones` row (city + min/max order + radius) → configured city fee (never assumed free).
3. **Default** — configured default delivery fee.
Until store coordinates are configured, the calculator falls back to the default fee and the admin sees a "store location not configured" notice. Address coordinates in the MVP come from browser geolocation with manual lat/lng entry as fallback; a map picker or geocoding can be added later with no schema change.

## 12. Order flow

Address → delivery calculation → payment method → review → place. Placement runs in one server function: re-validate cart, re-price from DB, re-check stock, recompute delivery and totals, generate the order number, insert order + items + payment + inventory transactions, decrement stock atomically (no negative inventory), clear cart, write first status history row. Duplicate submissions blocked by a client-generated `idempotency_key` unique constraint plus a disabled submit button.
Order number format `DSM-YYYYMMDD-####` (e.g. DSM-20260813-0001), generated server-side with a per-day sequence; unique, and separate from the uuid primary key.
Statuses: Pending → Confirmed → Preparing → Ready for Delivery → Out for Delivery → Delivered (or Cancelled), shown as a timestamped timeline from `order_status_history`. Cancellation restocks via compensating inventory transactions.

## 13. Inventory flow

Stock status derives from `stock_qty` vs `min_stock` (In Stock / Low Stock / Out of Stock). Every change writes an `inventory_transactions` row. Add-to-cart and checkout validate stock; placement re-validates server-side and fails cleanly if an item ran out.

## 14. Implementation phases

1. **Foundation** — enable Cloud; single migration (schema + grants + RLS + `has_role()` + storage buckets/policies + store/payment/delivery settings + sample data); auth pages, profile trigger, admin gate.
2. **Storefront** — De Silva Mini Mart branding and layout shell, bottom nav, home, categories, product listing, search, product details, responsive mobile layout.
3. **Shopping** — cart, addresses, checkout, order summary.
4. **Delivery + payment** — distance calculation, ₱1,000 / 2 KM free delivery, city delivery, Bank Transfer, GCash, COD, receipt upload.
5. **Orders** — order creation, order number, confirmation, tracking, history.
6. **Admin** — dashboard, products, categories, inventory, orders, payment verification, store/payment/delivery settings.
7. **Final QA** — RLS testing, storage security, checkout, inventory, payment, mobile, error handling, build verification.

Phases 1–5 are the launchable core; Phase 6 is required before real trading.

## 15. Dependencies

None beyond what is installed. No map SDK, no payment SDK, no animation library.

## 16. Risks

- Manual payment verification is an operational bottleneck — mitigated with a clear admin queue.
- Store coordinates unset at launch → free-delivery rule inactive until configured; surfaced as an admin warning.
- Address coordinate accuracy without a map picker — geolocation plus admin override on the order.
- Stock races on concurrent orders — server-side re-validation and atomic decrements.
- Receipt privacy — private bucket + signed URLs only.
- Rounding errors — integer centavos throughout.

## 17. Credit efficiency

One large migration instead of many; one small shared component library reused by storefront and admin; shadcn primitives untouched; one settings pattern for store/payment/delivery; no animations, marketing sections, analytics, AI recommendations, loyalty, referrals, chat, rider GPS, multi-vendor, automated gateway or complex maps. Schema leaves room for those later.

## 18. Still to be provided by the owner (via Admin, not code)

Real store address, city, latitude/longitude, phone, email, logo, bank details, GCash details and QR, city delivery fee and default delivery fee, and the real product catalog. Development proceeds with placeholders — nothing is blocked.
