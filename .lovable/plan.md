# Phase 2 — Database Migration (SAKADA architecture)

Backend/database only. No OTP auth, no storefront redesign, no compact product UI. Frontend is touched only where the schema change would otherwise break the running app.

## 1. Added

**Enum** `sakada_status`: `pending`, `approved`, `rejected`, `suspended`.

**Table `stores`** — `id`, `owner_id` (auth user), `store_name`, `store_address`, `contact_number`, `business_type`, `notes`, `sakada_status` (default `pending`), `applied_at`, `reviewed_at`, `reviewed_by`, `review_note`, `created_at`, `updated_at`. One store per owner (unique `owner_id`), `updated_at` trigger, grants for `authenticated` + `service_role`.

**`products.sakada_price_cents`** — nullable bigint, non-negative. Never exposed to public/regular callers.

**`orders`** — `store_id` (nullable, references `stores`), `store_name_snapshot` (nullable text), `pricing_mode` text with a `regular` | `sakada` check, default `regular`.

**Functions**
- `my_store()` — the caller's own store row.
- `apply_for_store(...)` — owner submits/updates a `pending` application.
- `has_sakada()` — true only when the caller owns an `approved` store.
- `get_catalog()` — public catalog returning one effective price per product; the SAKADA price is substituted server-side only for approved-store callers and is never present in the payload otherwise.
- `admin_list_stores()`, `admin_review_store(p_store_id, p_status, p_note)` — approve / reject / suspend / reactivate, stamping `reviewed_at`, `reviewed_by`, `review_note`. Both gated by `has_role(auth.uid(),'admin')`.

## 2. Removed

- Table `inventory_adjustments` and enum `adjustment_reason`.
- Function `admin_adjust_stock`.
- Stock deduction in `place_order` and stock restoration in `admin_cancel_order`.
- Product columns `sku`, `barcode`, `stock_qty`, `cost_price_cents`, `unit`, `description`.
- `store_settings.low_stock_threshold`.
- `order_items.unit` is kept (historical snapshot); `order_public_json` keeps returning it.

## 3. `place_order` rewrite

- No stock reads, writes, or inventory rows.
- Validates each product is `is_active`; unknown/inactive item → `UNAVAILABLE_ITEM`.
- Resolves the caller's approved store; sets `store_id`, `store_name_snapshot`, `pricing_mode`.
- Prices always recomputed server-side from `products`: SAKADA mode uses `coalesce(sakada_price_cents, price_cents)`, regular mode uses `price_cents`. Client-sent prices are ignored entirely.
- Idempotency key, order numbering, status history unchanged.

## 4. Security / RLS (with your 3 corrections)

**Stores always start pending.** No client INSERT path can set a status at all: the owner INSERT policy requires `sakada_status = 'pending'` in its WITH CHECK, and a BEFORE INSERT trigger force-sets `sakada_status = 'pending'`, `applied_at = now()`, `reviewed_at/reviewed_by/review_note = null` regardless of what the payload contains. A direct Data API insert with `sakada_status: 'approved'` is therefore rejected, and even a coerced value is overwritten.

**Owner-editable vs admin-only fields.** Column-level `GRANT UPDATE (store_name, store_address, contact_number, business_type, notes)` to `authenticated` — the owner has no UPDATE privilege on `sakada_status`, `applied_at`, `reviewed_at`, `reviewed_by`, `review_note` at all, so a direct PATCH on those columns is a permission error, not just a policy failure. A BEFORE UPDATE trigger additionally restores the admin-controlled fields to their previous values on any non-admin update, and the owner UPDATE policy scopes rows to `owner_id = auth.uid()`. Status changes are possible only through `admin_review_store`, which is `security definer` and checks `has_role(auth.uid(),'admin')`.

**SAKADA price isolation.** `sakada_price_cents` is not granted to `anon` or `authenticated` — the table grant lists explicit non-SAKADA columns, so selecting it through the Data API errors and `select *` cannot leak it. Admin/service roles keep full access. The only path to the wholesale number is `get_catalog()` (security definer), which returns a single computed `effective_price_cents` and substitutes the SAKADA price only when the caller owns an `approved` store; it never returns the raw column.

- Admins read and update all store rows; no client deletes.
- Existing allowlist/`has_role`/`is_admin` model untouched.


## 5. Data safety

- Historical rows are only extended, never rewritten: 6 orders, 13 order items, 34 products, 7 categories, 24 status-history rows stay intact.
- Existing orders backfill to `store_id = null`, `store_name_snapshot = null`, `pricing_mode = 'regular'`.
- Order-item snapshots (name, unit, unit price, line total) are untouched by the product column drops.
- Dropped inventory data already exists in the Phase 1 backup workbook.

## 6. Minimum frontend edits (keep app running)

Only what the dropped columns break:
- `storefront.functions.ts` — column list and `PublicProduct` type; catalog reads move to `get_catalog()`.
- `admin.functions.ts` — remove `adjustStock` / `listAdjustments`, drop stock and cost fields from product create/update and CSV columns.
- Remove `admin.inventory.tsx` route and its nav entry in `admin.tsx`.
- `ProductCard`, `shop`, `index`, `product.$slug` (JSON-LD availability becomes InStock for active products), `cart.tsx`, `cart` context line type, `admin.products.tsx`, `admin.data.tsx` — remove stock/SKU/unit/cost references.
- No visual redesign; layout and styling stay as-is.

## 7. Verification and report

Data integrity: row counts for the 6 orders, 13 order items and 34 products; admin allowlist and `is_admin` still working; database linter; typecheck/build.

Explicit security tests, each run as the real role (anon key, a regular signed-in customer, an approved-store customer, an admin) against the live Data API — not just by reading policy text:

1. Anonymous product query — must return catalog fields with no `sakada_price_cents`; explicit select of that column must error.
2. Regular authenticated customer product query — same result, regular prices only.
3. Customer inserts a store with `sakada_status: 'approved'` — must be rejected, and any row that lands must be `pending`.
4. Customer updates own store `pending` → `approved` — must fail.
5. Customer updates `reviewed_at` / `reviewed_by` / `review_note` / `applied_at` — must fail; editable fields must still succeed.
6. Approved-store customer calls the catalog function — must receive SAKADA effective prices; the same account before approval must not.

Then a full report of every added and removed table, column and function plus the test results, and a stop for approval before Phase 3.

