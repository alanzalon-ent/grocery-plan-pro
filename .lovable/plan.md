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

## 4. Security / RLS

- `stores`: owner may read and insert their own row; owner may update only while `pending` and may never change `sakada_status`, `reviewed_*`. Admins read and update all. No client deletes.
- `products`: the existing public SELECT policy stays, but the anon/authenticated grant is narrowed to the non-SAKADA columns so `sakada_price_cents` is unreachable through the Data API; SAKADA pricing is only ever returned by `get_catalog()` after the approved-store check. Admin policies unchanged.
- Admin review functions are `security definer` with an explicit admin check and no self-approval path.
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

After migration: row-count checks for orders / order items / products, admin allowlist and `is_admin` still working, database linter for RLS gaps, a SAKADA-isolation check that a non-approved caller cannot obtain wholesale prices, and a typecheck/build. Then a full report of every added and removed table, column and function — and a stop for approval before Phase 3.
