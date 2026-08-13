# De Silva Mini Mart — V1.1: Customer Accounts + Admin Access Management

Adds customer authentication (required at checkout), customer order history, and admin-managed admin access. Guest browsing stays; guest checkout is removed.

## 1. User types (final)

1. Customer — registered account, browse + checkout, sees own orders only.
2. Guest visitor — browse, search, view details, add to cart. Cannot checkout.
3. Admin — full store management, single role `admin`, no staff role.

Excluded (unchanged): delivery, online payment, Loyverse API, loyalty, multi-store.

## 2. Storefront entry flow

- Header shows "Sign in" / account menu depending on session.
- New `/account/auth` page with tabs: Sign in, Create account, plus "Continue as guest" link back to the shop.
- Password recovery: "Forgot password" → reset email → `/account/reset-password` page that sets a new password.
- Email confirmation stays on (default). Signup shows a "check your email" state.

## 3. Checkout flow

Cart → (if not signed in) Sign in / Create account → Checkout → Pickup order placed → Confirmation.

- `/checkout` renders an auth prompt instead of the form when there is no session; the cart is preserved and the customer returns to checkout after signing in.
- Name, mobile, email prefill from the customer profile and stay editable for that order.
- Order notes remain optional. No delivery address.
- Order confirmation and tracking keep working exactly as today (order number + token).

## 4. Customer profile

`profiles` gains `mobile`. Profile fields: full name, email, mobile, created date. New `/account` area (protected):

- `/account` — profile details, editable name and mobile.
- `/account/orders` — previous orders and current status, newest first, with item lines.

## 5. Database changes

- `profiles`: add `mobile text`, add `updated_at` + trigger; add insert-own policy so a profile row can be created on first sign-in (plus a signup trigger that seeds full_name/email/mobile from auth metadata).
- `orders`: add `customer_id uuid references auth.users(id) on delete set null`, indexed. Snapshot columns `customer_name`, `mobile`, `email` stay as-is and are never rewritten later.
- New RLS on `orders` / `order_items`: customers may read rows where `customer_id = auth.uid()`. Admin policies unchanged. No customer update/delete.
- `place_order` updated: takes the caller's `auth.uid()` (via an authenticated wrapper), rejects anonymous calls, stores `customer_id`, keeps snapshots and atomic stock deduction.
- New `admin_allowlist` table: `email` (citext unique), `is_active`, `invited_by`, `created_at`. Admin-only read/write via `is_admin()`.
- New `admin_add_allowlisted_email`, `admin_set_allowlist_active`, `admin_remove_allowlisted_email` security-definer functions, all guarded by `has_role(auth.uid(),'admin')`.
- Trigger/RPC that grants `user_roles.role = 'admin'` only when: the email is on the allowlist, active, and `auth.users.email_confirmed_at` is not null. Nothing else can insert into `user_roles`.

## 6. Security model

- No public admin registration, no self-promotion: `user_roles` writes only via the allowlist path.
- An admin cannot deactivate or remove their own row (prevents lockout).
- Customers read only their own orders (RLS by `customer_id`); guests still use the order-number + token/mobile lookup for orders they placed before... (not applicable in V1.1 — all new orders are authenticated).
- Cost price and low-stock threshold remain admin-only.
- Checkout server function requires `requireSupabaseAuth`; the UI gate is UX only.

## 7. Admin settings — "Admin Access"

New section in `/admin/settings`: list allowlisted emails with status, add email, activate/deactivate, remove. Shows whether the email has confirmed and claimed admin access.

## 8. Implementation phases

1. Migration: profiles.mobile, orders.customer_id, customer RLS, admin_allowlist + functions, updated `place_order`.
2. Auth surface: `/account/auth`, reset-password route, header session state, sign-out hygiene.
3. Account area: profile page, order history page under the protected layout.
4. Checkout gate + prefill; remove guest checkout path.
5. Admin Access UI in settings.
6. QA: signup → confirm → checkout → order visible in history; admin allowlist add/deactivate/remove; guest blocked at checkout.

## 9. Technical notes

- Customer routes live under the existing `_authenticated` layout (redirect target becomes `/account/auth` for customer routes, `/admin/login` stays for admin).
- Order placement moves to an authenticated server fn calling the updated `place_order` RPC.
- Google sign-in is not included unless requested; email/password only.
