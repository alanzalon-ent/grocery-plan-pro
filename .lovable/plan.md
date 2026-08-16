# De Silva Mini Mart — SAKADA Ordering Application (V2)

Evolves the existing site into a mobile/tablet-first, installable ordering application for sari-sari stores and retailers. Nothing is rebuilt from scratch.

## 1. Preserved

- Branding: logo, colors, typography, `StoreShell` header/footer.
- Routes and layouts: storefront routes, `_authenticated` gate, `/admin` area, separate admin login.
- Admin model: single `admin` role, email allowlist table and functions, `has_role` / `is_admin`.
- Order engine: order numbering (`DSM-YYYYMMDD-####`), status enum, server-side transition rules, admin order management, customer order history.
- Cart context, checkout auth gate, customer profile page, SEO/config where still applicable.

## 2. Modified

- Product model and every reader of it (catalog, product page, admin products, CSV, JSON-LD).
- Product menu UI: large cards → compact ordering interface.
- Customer authentication: email/password → mobile number + SMS OTP.
- Checkout: adds store confirmation and SAKADA pricing mode.
- Admin dashboard: distributor metrics instead of inventory metrics.
- Layout priorities: phone and tablet only; desktop simply reuses the tablet layout at max width. No desktop-specific interface.

## 3. Removed

- Inventory entirely: `inventory_adjustments` table, `admin_adjust_stock`, stock deduction/restore in `place_order`, `store_settings.low_stock_threshold`, Admin → Inventory page, all stock/out-of-stock UI and validation.
- Product fields no longer used: `sku`, `barcode`, `stock_qty`, `cost_price_cents`, `unit`, `description`.
- Guest checkout (already removed) stays removed.

## 4. Existing data safety

No destructive step runs without confirmation.

- Before phase 1 I will report exact counts of customer accounts, orders, order items and products currently stored.
- I will export the current products, orders and order items to CSV as a backup artifact you can download.
- Historical orders are preserved. `order_items` already snapshots product name, unit price and line total, so dropping product columns does not damage history. Existing orders get `store_id = null`, `pricing_mode = 'regular'`.
- Dropped product columns are the only irreversible schema loss; the CSV backup captures them first.
- Existing accounts: email-based sign-in is kept working as a legacy path so no account is orphaned; new signups are mobile-first. If you'd rather clear test accounts, say so and I'll do it as a separate confirmed step.

## 5. Application shape (PWA, mobile & tablet)

- Web app manifest: name "De Silva Mini Mart", short name "De Silva", `display: standalone`, theme/background colors from the brand palette, maskable icons generated from the existing logo (unmodified artwork, padded only).
- Head tags for manifest, theme-color, apple-touch-icon, mobile viewport.
- Manifest-only installability — no service worker and no offline caching, since offline ordering isn't in scope. Installed app opens standalone and feels app-like.
- App-like navigation: bottom tab bar on phones (Shop, Orders, Cart, Account), compact top bar with the logo; sticky bottom cart/order bar on the product menu.
- Portability: everything stays standard React + TanStack Start + Postgres/Supabase SDK in the Git repo, no Lovable-only APIs in application code, env-driven configuration.

## 6. Authentication

Primary identity is the mobile number, verified by SMS OTP; no customer password.

- Sign in: mobile → send code → verify → signed in.
- Create account: full name + mobile (+ optional email) → OTP → account created.
- Admin sign-in stays separate on email + password.
- **Requires an SMS provider.** Phone OTP needs Twilio (or equivalent) credentials — Account SID, Auth Token, Messaging Service SID — plus per-message cost. This is the one hard blocker: I'll request these as secrets at phase 2, and phone sign-in cannot be verified end to end until they exist.

**PIN quick login**

- Set only after a successful OTP authentication; 4–6 digits.
- Stored on-device as a salted hash used to unlock the locally held refresh token. Never sent to the server, never a credential, never able to mint a session on its own.
- Attempt limiting: after 5 wrong PINs the stored session is wiped and full OTP is required.

**Two-month re-authentication (calendar)**

- Each full OTP auth stamps `last_full_auth_at` and computes `full_auth_expires_at` by adding 2 calendar months (Aug 16 → Oct 16; end-of-month clamps, e.g. Dec 31 → Feb 28/29).
- Activity never extends it. On expiry: sign out, refuse PIN unlock, require OTP.
- Enforced server-side too — order placement and other sensitive server functions reject a session whose `full_auth_expires_at` has passed, not just the client.

## 7. Store / SAKADA architecture

New table `stores`: `id`, `owner_id`, `store_name`, `store_address`, `contact_number`, `business_type`, `notes`, `sakada_status`, `applied_at`, `reviewed_at`, `reviewed_by`, `review_note`, timestamps.

`sakada_status` enum: `pending`, `approved`, `rejected`, `suspended`.

- Account → Settings → Add Store submits an application (`pending`). One store per account enforced in V1; the schema is per-owner rows so multiple stores are a later flag flip, not a redesign.
- Only `approved` grants SAKADA. Rejected/suspended fall back to regular pricing with a clear status message.
- Where an approved store exists, the app leads with the store name: "Juan's Sari-Sari Store — SAKADA • Active".

## 8. Product architecture

`products` keeps: `id`, `name`, `slug` (routing only, never shown as data), `price_cents`, `sakada_price_cents` (nullable), `image_url`, `is_active`, `category_id`, timestamps.

- Availability is `is_active` only.
- `sakada_price_cents` is resolved server-side: the catalog function returns an effective price per product, substituting the SAKADA price only when the caller has an approved store. Unauthorized callers never receive the wholesale number in any payload.

## 9. Order architecture

`orders` gains `store_id`, `store_name_snapshot`, `pricing_mode` (`regular` | `sakada`). `order_items` keeps product reference, name snapshot, unit price snapshot, quantity, line total.

- `place_order` rewritten: no stock reads or writes, records store and pricing mode, recomputes prices server-side (client-sent prices are never trusted).
- Status transitions unchanged and still enforced server-side; cancellation no longer restores stock.
- **Reorder** on completed orders: rebuilds the cart from the order's items at current prices, skipping inactive products, and reports what was skipped.

## 10. Admin architecture

- **Distributor Dashboard**: total / pending / preparing / ready / completed orders, total customers, SAKADA stores, pending applications, total products, recent orders. No inventory metrics.
- **SAKADA Applications**: store name, owner, mobile, email, address, business type, application date, status; approve / reject / suspend / reactivate, each recording `reviewed_at`, `reviewed_by`, `review_note`.
- **Customers & Stores**: customer name, mobile, optional email, store name/address, SAKADA status, registration date, order count; drill into store and order history. No credential data anywhere.
- **Products**: name, regular price, SAKADA price, image, active toggle. Nothing else.
- **Admin Access**: existing allowlist management, unchanged.
- Inventory page removed from the admin nav.

## 11. Import / export

Standard product export columns, exactly: `Product Name`, `Price`, `SAKADA Price`, `Product Image`. No `Product ID` — the standard file stays clean for everyday use.

A separate **Internal backup export** (clearly labelled, admin-only) adds a leading `Product ID` column for exact round-tripping. Import accepts `Product ID` when present, so a backup file re-imports precisely; the standard file matches by name.

- Import pipeline: upload → parse → validate (name required; price required and non-negative; SAKADA price optional and non-negative; image optional) → match → preview → confirm.
- Matching order: exact `Product ID` when present → exact normalized name match → fuzzy name candidates. Fuzzy candidates are never auto-applied; the preview lists each as "possible match" with the target product shown, and the admin picks update-this / create-new / skip per row. Rows with no match default to create.
- Preview summary shows create / update / uncertain / error counts before anything is written.
- Export: UTF-8 BOM, CRLF, fully quoted, catalog only, Excel-clean.

## 11a. Phase 1 audit results (read-only, completed)

Current records: 4 customer profiles (all with mobile and email), 6 orders (4 completed, 2 confirmed; 5 linked to an account), 13 order items (all still linked to a live product), 34 products (all active, all with cost price and stock, none with an image), 7 categories, 13 inventory adjustments, 24 status-history rows, 2 admin allowlist entries, 2 role rows.

Implications: nothing is orphaned, so dropping inventory and product columns is safe once the CSV backup exists. The one order without `customer_id` predates customer accounts and stays as a snapshot-only historical order. No product images exist yet, so the catalog UI must look right without images.

Writing the CSV backup files needs build mode (plan mode is read-only). On approval, the first action is exporting products, orders, order items, status history, inventory adjustments, categories, profiles and the admin allowlist to downloadable CSVs — then stopping for your review before any migration.


## 12. Security

- RLS: customers read/write only their own store row and read only their own orders; `sakada_status` and review fields are admin-write only via security-definer functions.
- SAKADA price resolved and gated server-side, never merely hidden client-side.
- All admin mutations behind `has_role(auth.uid(),'admin')`.
- Session freshness (2-month rule) checked server-side on order placement.
- No public admin signup, no self-promotion, admin auth separate from customer auth.

## 13. Phases

1. **Backup & audit** — count records, export products/orders/items to CSV, confirm with you before any drop.
2. **Migration** — add `stores` + `sakada_status`, `products.sakada_price_cents`, order columns; drop inventory table/columns/functions; rewrite `place_order`; RLS and admin review functions.
3. **Auth** — phone OTP sign-in/up, mobile-first profile, PIN quick login, calendar 2-month re-auth (client + server).
4. **Stores** — Add Store form, application status screen, store identity in header and account.
5. **App shell & catalog UI** — manifest/icons/standalone, bottom tab navigation, compact phone list, tablet grid + side order panel, category chips, search, sticky cart bar.
6. **Checkout & orders** — store confirmation, pricing mode, order detail, reorder.
7. **Admin** — distributor dashboard, SAKADA applications, customers & stores, simplified product form, 4-column import/export with match preview, remove inventory page.
8. **QA** — OTP signup → add store → admin approve → SAKADA prices → order → status flow → reorder; PIN unlock and forced re-auth; regular vs SAKADA price isolation; guest blocked at checkout; install check on phone and tablet.

## 14. Technical notes and blockers

- **Blocker:** Twilio (or equivalent) SMS credentials are required before phone OTP works.
- Dropping product columns touches storefront functions, admin functions, CSV utilities, cart line type, product detail page and JSON-LD offers (availability becomes InStock for active products).
- Not built now: inventory, delivery, payments, credit terms, wholesale tiers, per-customer pricing, bulk discounts, multiple stores per account, sales reps, loyalty, Loyverse API, desktop-specific UI, native packaging, offline mode.
