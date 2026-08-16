# De Silva Mini Mart — SAKADA Wholesale System (V2)

This evolves the existing site into a store-to-store ordering platform. Nothing is rebuilt from scratch: the storefront shell, branding, admin dashboard, order status engine, auth gate and route structure all stay.

## 1. What is preserved

- Branding: logo, colors, typography, `StoreShell` header/footer, SEO/JSON-LD, sitemap.
- Routes and layouts: public storefront, `_authenticated` gate, `/admin` area, admin login separation.
- Admin model: single `admin` role, allowlist table + `admin_add/remove/set_active` functions, `has_role`/`is_admin`.
- Orders engine: order numbering (`DSM-YYYYMMDD-####`), status transitions, admin status changes, order history, snapshots of name/price.
- Cart context, checkout auth gate, customer order history, profile page.

## 2. What is removed

Inventory is out of scope entirely.

- Product columns dropped: `sku`, `barcode`, `stock_qty`, `cost_price_cents`, `unit`, `description`.
- Dropped: `inventory_adjustments` table, `admin_adjust_stock`, `store_settings.low_stock_threshold`, the Admin → Inventory page, all stock badges/"out of stock" UI, stock deduction and restore-on-cancel logic.
- Product CSV import/export reduced to 3 columns.
- Email/password as the customer's primary login (email becomes optional profile data).
- Guest checkout stays removed; existing customer accounts and orders are wiped (fresh start), admin allowlist preserved.

## 3. What is added

- **Stores + SAKADA**: store profiles, application/approval lifecycle, store-scoped ordering.
- **Mobile OTP login**: phone number as primary identity.
- **PIN quick login** with a hard 2-month re-authentication ceiling.
- **Wholesale price** per product, visible only to approved SAKADA stores.
- **Admin**: SAKADA applications queue, customers & stores management page, distributor dashboard metrics.
- **Reorder** from completed orders at current prices.
- **Compact POS-style product menu** replacing the current card grid.

## 4. Authentication changes

Primary identity becomes the mobile number using SMS OTP phone auth.

- `/account/auth` becomes: Mobile Number → send code → verify code → signed in. Create Account collects Full Name + Mobile (+ optional email) and verifies by the same code.
- Password is no longer the customer credential; "Forgot Password" is replaced by "resend code" (OTP is inherently recoverable). Admin sign-in keeps email + password, unchanged and separate.
- **Requires an SMS provider.** Supabase phone auth needs Twilio (or equivalent) credentials — Account SID, Auth Token, Messaging Service SID. I'll request these as secrets at build time; SMS is billed by the provider. Until they're supplied, phone sign-in cannot work end to end.
- **PIN quick login**: after a verified sign-in, the customer may set a 4–6 digit PIN. The PIN unlocks a locally stored refresh session on that device only; it is never a server credential and never issues a new session on its own.
- **2-month ceiling**: each full OTP authentication stamps `last_full_auth_at`. A client guard plus a server check reject any session (including PIN unlock) older than 60 days, force sign-out, and require a fresh OTP. Continued usage does not extend the window.

## 5. Store / SAKADA architecture

New table `stores`: `id`, `owner_id`, `store_name`, `store_address`, `contact_number`, `business_type`, `notes`, `sakada_status`, `applied_at`, `reviewed_at`, `reviewed_by`, `review_note`, timestamps.

`sakada_status` enum: `pending`, `approved`, `rejected`, `suspended`.

- Customer: Account → Settings → Add Store → submits → `pending`. One store per account in V1 (schema allows more later).
- Only `approved` grants SAKADA. `rejected`/`suspended` show a clear status message and fall back to regular pricing.
- Where a store exists, the UI leads with the store name ("Juan's Sari-Sari Store — SAKADA • Active") instead of the person's name.

## 6. Product architecture

`products` keeps only: `id`, `name`, `slug`, `price_cents`, `wholesale_price_cents` (nullable), `image_url`, `is_active`, `category_id`, timestamps.

- Availability is driven purely by `is_active`.
- `wholesale_price_cents` is never returned to anonymous/regular sessions — a dedicated server function returns wholesale prices only when the caller has an approved store.

## 7. Order architecture

`orders` gains `store_id`, `store_name_snapshot`, `is_sakada`, and `pricing_mode` (`regular` | `sakada`). `order_items` keeps product name + unit price snapshot + quantity + line total; the stock/inventory side effects are removed from `place_order`.

- Checkout: cart → confirm store (if SAKADA) → review → place order. Pickup only.
- Status transitions unchanged and still enforced server-side; cancellation no longer restores stock.
- **Reorder**: rebuilds the cart from a completed order's items, skipping inactive products, always at current prices.

## 8. Admin architecture

- **Dashboard** → "Distributor Dashboard": total/pending/preparing/ready/completed orders, total customers, SAKADA stores, pending applications, product count, recent orders. No inventory metrics.
- **SAKADA Applications**: queue of pending stores with full store details; approve / reject / suspend / reactivate, each writing a review note and audit fields.
- **Customers & Stores**: list of accounts with name, mobile, optional email, store name/address, SAKADA status, registration date, order count; drill into store and orders. Never any credential data.
- **Products**: name, price, wholesale price, image, active toggle.
- **Admin Access**: unchanged allowlist management.
- Inventory page removed from the admin nav.

## 9. Import / export

CSV/Excel with exactly three columns: `Product Name`, `Price`, `Product Image`.

- Import: upload → parse → validate (name required, price required and non-negative, image optional) → preview with new/update/error counts → confirm.
- Identity for updates is the internal slug derived from the product name, so re-importing updates rather than duplicating. Internal IDs are never shown in the storefront.
- Export: UTF-8 BOM, CRLF, quoted fields, catalog only.

## 10. UI changes

- **Product menu** becomes a compact ordering terminal: small square thumbnails, name, price, inline quantity stepper with fast add.
  - Mobile: dense vertical rows (image | name | price | add) with a sticky bottom cart bar.
  - Tablet: tighter grid.
  - Desktop: product list plus a persistent order panel side by side.
- Category chips + search stay pinned above the list.
- SAKADA customers see wholesale price with the regular price struck through, plus a store identity badge in the header and at checkout.
- No SKU, stock, or technical fields anywhere customer-facing.

## 11. Security

- RLS: customers read/write only their own `stores` and read only their own orders; store status fields are admin-write only (customers cannot set `approved`).
- Wholesale price gated server-side, not just hidden in the UI.
- Admin actions all go through security-definer functions guarded by `has_role(auth.uid(),'admin')`.
- Session age validated on the server for order placement, not only in the browser.
- Admin allowlist, no self-promotion, no public admin signup — unchanged.

## 12. Implementation phases

1. **Migration**: drop inventory columns/table/functions, add `wholesale_price_cents`, create `stores` + `sakada_status`, extend `orders`, rewrite `place_order`, add store/SAKADA RLS + admin review functions, clear existing customer data.
2. **Auth**: phone OTP sign-in/sign-up, profile mobile-first, PIN quick login, 2-month re-auth enforcement.
3. **Stores**: Add Store form, application status page, store identity in header/account.
4. **Catalog UI**: compact product menu, responsive layouts, SAKADA pricing display.
5. **Checkout & orders**: store selection, order snapshots, my orders detail, reorder.
6. **Admin**: distributor dashboard, SAKADA applications, customers & stores, product form, 3-column import/export, remove inventory page.
7. **QA**: OTP signup → add store → admin approve → wholesale prices → order → status flow → reorder; verify regular vs SAKADA and guest blocks.

## 13. Technical notes

- Phone auth requires Twilio credentials before phase 2 can be verified end to end.
- Dropping product columns requires updating every reader: storefront functions, admin functions, CSV utilities, product detail page and JSON-LD offers (availability becomes `InStock` for active products).
- Not built now: multiple stores per account, wholesale tiers, per-customer pricing, bulk discounts, delivery, payments, credit terms, reports, Loyverse integration.
