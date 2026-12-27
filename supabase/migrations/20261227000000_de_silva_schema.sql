-- ============================================================================
-- De Silva Mini Mart — Online Ordering: full schema for a FRESH Supabase
-- project (data reset; no data migration from Lovable Cloud).
--
-- Run once in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Consolidated 2026-12-27 from the 29 Lovable-era migrations in this folder
-- (kept for history; do NOT run those on the new project).
--
-- What it creates:
--   Enums: app_role (admin, staff), order_status, sakada_status
--   Tables: profiles, user_roles, admin_allowlist, categories, products,
--     stores (SAKADA wholesale), store_settings, orders, order_items,
--     order_status_history, order_counters, notifications,
--     push_subscriptions, push_deliveries, native_push_tokens, app_config,
--     role_change_log, admin_deletion_log
--   RPCs: catalog/pricing, place_order, order lookup, my_orders/my_store,
--     apply_for_store, admin/staff order + catalog + store review + access
--     management, notifications + push dispatch triggers.
--   RLS enabled on every table with the original policies; grants as original.
--   Realtime: notifications, orders, order_status_history.
--   Seeds: default store_settings row, 7 starter categories, admin allowlist
--     emails from the original migrations, push_dispatch_secret (generated).
--     NO sample products (fresh catalog), NO push_dispatch_url — set it after
--     the Vercel domain is known (see note at the app_config seed).
--   No storage buckets: the app does not use Supabase Storage (product
--     images are external image_url values).
--   No auth trigger: profiles are created by the app (record_full_verification
--     / profile upsert) after signup.
--
-- First admin: sign up in the app with an allowlisted email (see
-- admin_allowlist seeds below), then open /admin — claim_admin_access()
-- grants the admin role. Add more admins from Admin -> Access.
--
-- Safe to re-run: creates are guarded (if not exists / drop-if-exists for
-- policies and triggers / on-conflict seeds). Re-running does not delete data.
-- ============================================================================

create extension if not exists pgcrypto;

-- app_role must include 'staff' (the Lovable DB had it; the old migrations
-- only created 'admin', which breaks is_staff() on a fresh database).
do $$ begin
  create type public.app_role as enum ('admin', 'staff');
exception when duplicate_object then null; end $$;


-- ===== from 20260813033423_ea711121-203a-4b67-a73f-14ff5fb9043e.sql =====


-- public.app_role created in header (admin, staff)
do $$ begin create type public.order_status as enum ('pending','confirmed','preparing','ready','completed','cancelled'); exception when duplicate_object then null; end $$;
do $$ begin create type public.adjustment_reason as enum ('order','cancel','manual','import'); exception when duplicate_object then null; end $$;

-- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  created_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- user_roles (no client writes at all)
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
drop policy if exists "user_roles_select_own" on public.user_roles;
create policy "user_roles_select_own" on public.user_roles for select to authenticated using (user_id = auth.uid());

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(auth.uid(), 'admin'::public.app_role)
$$;

-- categories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
grant select on public.categories to anon, authenticated;
grant insert, update, delete on public.categories to authenticated;
grant all on public.categories to service_role;
alter table public.categories enable row level security;
drop policy if exists "categories_public_read" on public.categories;
create policy "categories_public_read" on public.categories for select to anon, authenticated using (is_active = true);
drop policy if exists "categories_admin_read" on public.categories;
create policy "categories_admin_read" on public.categories for select to authenticated using (public.is_admin());
drop policy if exists "categories_admin_write" on public.categories;
create policy "categories_admin_write" on public.categories for insert to authenticated with check (public.is_admin());
drop policy if exists "categories_admin_update" on public.categories;
create policy "categories_admin_update" on public.categories for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "categories_admin_delete" on public.categories;
create policy "categories_admin_delete" on public.categories for delete to authenticated using (public.is_admin());

-- products
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  sku text not null unique,
  barcode text,
  category_id uuid references public.categories(id) on delete set null,
  description text,
  price_cents bigint not null default 0 check (price_cents >= 0),
  cost_price_cents bigint not null default 0 check (cost_price_cents >= 0),
  stock_qty int not null default 0 check (stock_qty >= 0),
  unit text not null default 'pc',
  image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;
grant all on public.products to service_role;
alter table public.products enable row level security;
drop policy if exists "products_public_read" on public.products;
create policy "products_public_read" on public.products for select to anon, authenticated using (is_active = true);
drop policy if exists "products_admin_read" on public.products;
create policy "products_admin_read" on public.products for select to authenticated using (public.is_admin());
drop policy if exists "products_admin_write" on public.products;
create policy "products_admin_write" on public.products for insert to authenticated with check (public.is_admin());
drop policy if exists "products_admin_update" on public.products;
create policy "products_admin_update" on public.products for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "products_admin_delete" on public.products;
create policy "products_admin_delete" on public.products for delete to authenticated using (public.is_admin());

create index if not exists products_category_active_idx on public.products (category_id, is_active);
create index if not exists products_name_trgm_idx on public.products using gin (to_tsvector('simple', name));

-- order counters
create table if not exists public.order_counters (
  order_date date primary key,
  last_seq int not null default 0
);
grant all on public.order_counters to service_role;
alter table public.order_counters enable row level security;

-- orders
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  access_token text not null unique,
  customer_name text not null,
  mobile text not null,
  email text,
  notes text,
  fulfillment_method text not null default 'pickup',
  status public.order_status not null default 'pending',
  subtotal_cents bigint not null default 0,
  total_cents bigint not null default 0,
  idempotency_key text unique,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, update on public.orders to authenticated;
grant all on public.orders to service_role;
alter table public.orders enable row level security;
drop policy if exists "orders_admin_read" on public.orders;
create policy "orders_admin_read" on public.orders for select to authenticated using (public.is_admin());
drop policy if exists "orders_admin_update" on public.orders;
create policy "orders_admin_update" on public.orders for update to authenticated using (public.is_admin()) with check (public.is_admin());
create index if not exists orders_status_created_idx on public.orders (status, created_at desc);
create index if not exists orders_mobile_idx on public.orders (mobile);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  sku text,
  unit text,
  unit_price_cents bigint not null,
  quantity int not null check (quantity > 0),
  line_total_cents bigint not null
);
grant select on public.order_items to authenticated;
grant all on public.order_items to service_role;
alter table public.order_items enable row level security;
drop policy if exists "order_items_admin_read" on public.order_items;
create policy "order_items_admin_read" on public.order_items for select to authenticated using (public.is_admin());
create index if not exists order_items_order_idx on public.order_items (order_id);

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  status public.order_status not null,
  note text,
  changed_by uuid,
  created_at timestamptz not null default now()
);
grant select on public.order_status_history to authenticated;
grant all on public.order_status_history to service_role;
alter table public.order_status_history enable row level security;
drop policy if exists "order_history_admin_read" on public.order_status_history;
create policy "order_history_admin_read" on public.order_status_history for select to authenticated using (public.is_admin());
create index if not exists order_history_order_idx on public.order_status_history (order_id, created_at);

create table if not exists public.inventory_adjustments (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products(id) on delete set null,
  change_qty int not null,
  reason public.adjustment_reason not null,
  order_id uuid references public.orders(id) on delete set null,
  created_by uuid,
  note text,
  created_at timestamptz not null default now()
);
grant select, insert on public.inventory_adjustments to authenticated;
grant all on public.inventory_adjustments to service_role;
alter table public.inventory_adjustments enable row level security;
drop policy if exists "adjustments_admin_read" on public.inventory_adjustments;
create policy "adjustments_admin_read" on public.inventory_adjustments for select to authenticated using (public.is_admin());
create index if not exists adjustments_product_idx on public.inventory_adjustments (product_id, created_at desc);
create index if not exists adjustments_order_reason_idx on public.inventory_adjustments (order_id, reason);

-- store settings
create table if not exists public.store_settings (
  id boolean primary key default true check (id),
  store_name text not null default 'De Silva Mini Mart',
  logo_url text,
  description text,
  phone text,
  email text,
  pickup_instructions text,
  currency text not null default 'PHP',
  low_stock_threshold int not null default 5,
  updated_at timestamptz not null default now()
);
grant select, update on public.store_settings to authenticated;
grant all on public.store_settings to service_role;
alter table public.store_settings enable row level security;
drop policy if exists "settings_admin_read" on public.store_settings;
create policy "settings_admin_read" on public.store_settings for select to authenticated using (public.is_admin());
drop policy if exists "settings_admin_update" on public.store_settings;
create policy "settings_admin_update" on public.store_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

insert into public.store_settings (id, description, phone, email, pickup_instructions)
values (true, 'Your daily essentials, always here.', '', '', 'Please wait for our confirmation before heading to the store. Bring your order number when you pick up.')
on conflict (id) do nothing;

-- public settings projection (public fields only)
create or replace function public.get_public_store_settings()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'store_name', s.store_name,
    'logo_url', s.logo_url,
    'description', s.description,
    'phone', s.phone,
    'email', s.email,
    'pickup_instructions', s.pickup_instructions,
    'currency', s.currency
  ) from public.store_settings s limit 1
$$;
grant execute on function public.get_public_store_settings() to anon, authenticated;

-- order number allocation (atomic)
create or replace function public.next_order_number()
returns text language plpgsql security definer set search_path = public as $$
declare v_seq int;
begin
  insert into public.order_counters (order_date, last_seq)
  values (current_date, 1)
  on conflict (order_date) do update set last_seq = public.order_counters.last_seq + 1
  returning last_seq into v_seq;
  return 'DSM-' || to_char(current_date, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');
end;
$$;

-- customer-safe order payload
create or replace function public.order_public_json(p_order_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'status', o.status,
    'customer_name', o.customer_name,
    'notes', o.notes,
    'fulfillment_method', o.fulfillment_method,
    'subtotal_cents', o.subtotal_cents,
    'total_cents', o.total_cents,
    'created_at', o.created_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_name', i.product_name,
        'unit', i.unit,
        'quantity', i.quantity,
        'unit_price_cents', i.unit_price_cents,
        'line_total_cents', i.line_total_cents
      ) order by i.product_name)
      from public.order_items i where i.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.orders o where o.id = p_order_id
$$;

-- place order
create or replace function public.place_order(
  p_customer_name text,
  p_mobile text,
  p_email text,
  p_notes text,
  p_items jsonb,
  p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_order_id uuid;
  v_token text;
  v_number text;
  v_subtotal bigint := 0;
  v_item jsonb;
  v_qty int;
  v_prod public.products%rowtype;
  v_line bigint;
begin
  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select id, access_token into v_order_id, v_token from public.orders where idempotency_key = p_idempotency_key;
    if v_order_id is not null then
      return jsonb_build_object('order_number', (select order_number from public.orders where id = v_order_id), 'access_token', v_token);
    end if;
  end if;

  if coalesce(trim(p_customer_name), '') = '' then raise exception 'INVALID_NAME'; end if;
  if coalesce(trim(p_mobile), '') = '' then raise exception 'INVALID_MOBILE'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'EMPTY_CART'; end if;

  v_number := public.next_order_number();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.orders (order_number, access_token, customer_name, mobile, email, notes, idempotency_key)
  values (v_number, v_token, trim(p_customer_name), trim(p_mobile), nullif(trim(coalesce(p_email,'')), ''), nullif(trim(coalesce(p_notes,'')), ''), nullif(p_idempotency_key, ''))
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::int;
    if v_qty is null or v_qty <= 0 or v_qty > 999 then raise exception 'INVALID_QUANTITY'; end if;

    update public.products
      set stock_qty = stock_qty - v_qty, updated_at = now()
      where id = (v_item->>'product_id')::uuid
        and is_active = true
        and stock_qty >= v_qty
      returning * into v_prod;

    if v_prod.id is null then raise exception 'UNAVAILABLE_ITEM'; end if;

    v_line := v_prod.price_cents * v_qty;
    v_subtotal := v_subtotal + v_line;

    insert into public.order_items (order_id, product_id, product_name, sku, unit, unit_price_cents, quantity, line_total_cents)
    values (v_order_id, v_prod.id, v_prod.name, v_prod.sku, v_prod.unit, v_prod.price_cents, v_qty, v_line);

    insert into public.inventory_adjustments (product_id, change_qty, reason, order_id, note)
    values (v_prod.id, -v_qty, 'order', v_order_id, v_number);
  end loop;

  update public.orders set subtotal_cents = v_subtotal, total_cents = v_subtotal where id = v_order_id;
  insert into public.order_status_history (order_id, status, note) values (v_order_id, 'pending', 'Order placed');

  return jsonb_build_object('order_number', v_number, 'access_token', v_token);
end;
$$;
grant execute on function public.place_order(text, text, text, text, jsonb, text) to anon, authenticated;

-- secure order access: token
create or replace function public.get_order_by_token(p_order_number text, p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  if coalesce(p_token, '') = '' or coalesce(p_order_number,'') = '' then return null; end if;
  select id into v_id from public.orders
    where order_number = upper(trim(p_order_number)) and access_token = p_token;
  if v_id is null then return null; end if;
  return public.order_public_json(v_id);
end;
$$;
grant execute on function public.get_order_by_token(text, text) to anon, authenticated;

-- secure order access: order number + mobile
create or replace function public.lookup_order(p_order_number text, p_mobile text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_id uuid; v_mobile text;
begin
  v_mobile := regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g');
  if v_mobile = '' or coalesce(p_order_number, '') = '' then return null; end if;
  select id into v_id from public.orders
    where order_number = upper(trim(p_order_number))
      and right(regexp_replace(mobile, '[^0-9]', '', 'g'), 10) = right(v_mobile, 10);
  if v_id is null then return null; end if;
  return public.order_public_json(v_id);
end;
$$;
grant execute on function public.lookup_order(text, text) to anon, authenticated;

-- admin: status transitions
create or replace function public.admin_change_order_status(p_order_id uuid, p_next public.order_status, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_current public.order_status; v_allowed boolean := false;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  select status into v_current from public.orders where id = p_order_id for update;
  if v_current is null then raise exception 'NOT_FOUND'; end if;

  if p_next = 'cancelled' then
    raise exception 'USE_CANCEL_FUNCTION';
  end if;

  v_allowed := (v_current = 'pending'   and p_next = 'confirmed')
            or (v_current = 'confirmed' and p_next = 'preparing')
            or (v_current = 'preparing' and p_next = 'ready')
            or (v_current = 'ready'     and p_next = 'completed');

  if not v_allowed then raise exception 'INVALID_TRANSITION'; end if;

  update public.orders set status = p_next where id = p_order_id and status = v_current;
  if not found then raise exception 'INVALID_TRANSITION'; end if;

  insert into public.order_status_history (order_id, status, note, changed_by)
  values (p_order_id, p_next, nullif(trim(coalesce(p_note,'')), ''), auth.uid());

  return jsonb_build_object('status', p_next);
end;
$$;
grant execute on function public.admin_change_order_status(uuid, public.order_status, text) to authenticated;

-- admin: idempotent cancellation with exactly-once restock
create or replace function public.admin_cancel_order(p_order_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_current public.order_status; v_already int; v_item record;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  select status into v_current from public.orders where id = p_order_id for update;
  if v_current is null then raise exception 'NOT_FOUND'; end if;
  if v_current not in ('pending','confirmed','preparing','ready') then raise exception 'NOT_CANCELLABLE'; end if;

  select count(*) into v_already from public.inventory_adjustments
    where order_id = p_order_id and reason = 'cancel';
  if v_already > 0 then raise exception 'NOT_CANCELLABLE'; end if;

  update public.orders set status = 'cancelled', cancelled_at = now()
    where id = p_order_id and status <> 'cancelled';
  if not found then raise exception 'NOT_CANCELLABLE'; end if;

  for v_item in select product_id, quantity from public.order_items where order_id = p_order_id and product_id is not null loop
    update public.products set stock_qty = stock_qty + v_item.quantity, updated_at = now() where id = v_item.product_id;
    insert into public.inventory_adjustments (product_id, change_qty, reason, order_id, created_by, note)
    values (v_item.product_id, v_item.quantity, 'cancel', p_order_id, auth.uid(), 'Order cancelled');
  end loop;

  insert into public.order_status_history (order_id, status, note, changed_by)
  values (p_order_id, 'cancelled', nullif(trim(coalesce(p_note,'')), ''), auth.uid());

  return jsonb_build_object('status', 'cancelled');
end;
$$;
grant execute on function public.admin_cancel_order(uuid, text) to authenticated;

-- admin: manual stock adjustment
create or replace function public.admin_adjust_stock(p_product_id uuid, p_change int, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_new int;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  if p_change = 0 then raise exception 'INVALID_CHANGE'; end if;
  update public.products set stock_qty = stock_qty + p_change, updated_at = now()
    where id = p_product_id and stock_qty + p_change >= 0
    returning stock_qty into v_new;
  if v_new is null then raise exception 'INVALID_CHANGE'; end if;
  insert into public.inventory_adjustments (product_id, change_qty, reason, created_by, note)
  values (p_product_id, p_change, 'manual', auth.uid(), nullif(trim(coalesce(p_note,'')), ''));
  return jsonb_build_object('stock_qty', v_new);
end;
$$;
grant execute on function public.admin_adjust_stock(uuid, int, text) to authenticated;


-- ===== from 20260813033509_746aa9c8-ed9b-44b5-bd62-deba88a6e16f.sql =====


-- Internal helpers must not be callable by visitors
revoke all on function public.has_role(uuid, public.app_role) from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.next_order_number() from public, anon, authenticated;
revoke all on function public.order_public_json(uuid) from public, anon, authenticated;
revoke all on function public.admin_change_order_status(uuid, public.order_status, text) from public, anon;
revoke all on function public.admin_cancel_order(uuid, text) from public, anon;
revoke all on function public.admin_adjust_stock(uuid, int, text) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.admin_change_order_status(uuid, public.order_status, text) to authenticated;
grant execute on function public.admin_cancel_order(uuid, text) to authenticated;
grant execute on function public.admin_adjust_stock(uuid, int, text) to authenticated;

-- order_counters is internal bookkeeping: no client access at all
drop policy if exists "order_counters_no_client_access" on public.order_counters;
create policy "order_counters_no_client_access" on public.order_counters for select to authenticated using (false);

-- Categories
insert into public.categories (name, slug, sort_order) values
  ('Rice & Grains','rice-grains',1),
  ('Canned Goods','canned-goods',2),
  ('Snacks','snacks',3),
  ('Beverages','beverages',4),
  ('Condiments & Cooking','condiments-cooking',5),
  ('Household','household',6),
  ('Personal Care','personal-care',7)
on conflict (slug) do nothing;

-- [sample products omitted: fresh catalog]


-- ===== from 20260813044631_09a7ad4f-17bf-4074-9b4a-6b641e38b032.sql =====

-- 1. profiles: mobile + updated_at + insert/own policies
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS mobile text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
drop trigger if exists update_profiles_updated_at on public.profiles;
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  FOR INSERT TO authenticated WITH CHECK (id = auth.uid());

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

-- 2. orders: customer_id
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS orders_customer_id_idx ON public.orders (customer_id);

DROP POLICY IF EXISTS orders_customer_read ON public.orders;
drop policy if exists orders_customer_read on public.orders;
create policy orders_customer_read on public.orders
  FOR SELECT TO authenticated USING (customer_id = auth.uid());

DROP POLICY IF EXISTS order_items_customer_read ON public.order_items;
drop policy if exists order_items_customer_read on public.order_items;
create policy order_items_customer_read on public.order_items
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND o.customer_id = auth.uid())
  );

-- 3. place_order requires an authenticated caller and records customer_id
CREATE OR REPLACE FUNCTION public.place_order(p_customer_name text, p_mobile text, p_email text, p_notes text, p_items jsonb, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_order_id uuid;
  v_token text;
  v_number text;
  v_subtotal bigint := 0;
  v_item jsonb;
  v_qty int;
  v_prod public.products%rowtype;
  v_line bigint;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select id, access_token into v_order_id, v_token from public.orders where idempotency_key = p_idempotency_key;
    if v_order_id is not null then
      return jsonb_build_object('order_number', (select order_number from public.orders where id = v_order_id), 'access_token', v_token);
    end if;
  end if;

  if coalesce(trim(p_customer_name), '') = '' then raise exception 'INVALID_NAME'; end if;
  if coalesce(trim(p_mobile), '') = '' then raise exception 'INVALID_MOBILE'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'EMPTY_CART'; end if;

  v_number := public.next_order_number();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.orders (order_number, access_token, customer_id, customer_name, mobile, email, notes, idempotency_key)
  values (v_number, v_token, v_uid, trim(p_customer_name), trim(p_mobile), nullif(trim(coalesce(p_email,'')), ''), nullif(trim(coalesce(p_notes,'')), ''), nullif(p_idempotency_key, ''))
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::int;
    if v_qty is null or v_qty <= 0 or v_qty > 999 then raise exception 'INVALID_QUANTITY'; end if;

    update public.products
      set stock_qty = stock_qty - v_qty, updated_at = now()
      where id = (v_item->>'product_id')::uuid
        and is_active = true
        and stock_qty >= v_qty
      returning * into v_prod;

    if v_prod.id is null then raise exception 'UNAVAILABLE_ITEM'; end if;

    v_line := v_prod.price_cents * v_qty;
    v_subtotal := v_subtotal + v_line;

    insert into public.order_items (order_id, product_id, product_name, sku, unit, unit_price_cents, quantity, line_total_cents)
    values (v_order_id, v_prod.id, v_prod.name, v_prod.sku, v_prod.unit, v_prod.price_cents, v_qty, v_line);

    insert into public.inventory_adjustments (product_id, change_qty, reason, order_id, note)
    values (v_prod.id, -v_qty, 'order', v_order_id, v_number);
  end loop;

  update public.orders set subtotal_cents = v_subtotal, total_cents = v_subtotal where id = v_order_id;
  insert into public.order_status_history (order_id, status, note) values (v_order_id, 'pending', 'Order placed');

  return jsonb_build_object('order_number', v_number, 'access_token', v_token);
end;
$function$;

REVOKE EXECUTE ON FUNCTION public.place_order(text, text, text, text, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.place_order(text, text, text, text, jsonb, text) TO authenticated, service_role;

-- 4. customer order history
CREATE OR REPLACE FUNCTION public.my_orders()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select coalesce(jsonb_agg(public.order_public_json(o.id) order by o.created_at desc), '[]'::jsonb)
  from public.orders o where o.customer_id = auth.uid()
$$;
REVOKE EXECUTE ON FUNCTION public.my_orders() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_orders() TO authenticated, service_role;

-- 5. admin allowlist
CREATE TABLE IF NOT EXISTS public.admin_allowlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  invited_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_allowlist_email_key ON public.admin_allowlist (lower(email));

GRANT SELECT ON public.admin_allowlist TO authenticated;
GRANT ALL ON public.admin_allowlist TO service_role;

ALTER TABLE public.admin_allowlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_allowlist_admin_read ON public.admin_allowlist;
drop policy if exists admin_allowlist_admin_read on public.admin_allowlist;
create policy admin_allowlist_admin_read on public.admin_allowlist
  FOR SELECT TO authenticated USING (public.is_admin());

DROP TRIGGER IF EXISTS update_admin_allowlist_updated_at ON public.admin_allowlist;
drop trigger if exists update_admin_allowlist_updated_at on public.admin_allowlist;
CREATE TRIGGER update_admin_allowlist_updated_at BEFORE UPDATE ON public.admin_allowlist
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- seed the existing owner so they stay admin
INSERT INTO public.admin_allowlist (email, is_active)
SELECT 'earljhensenalanzalon@gmail.com', true
WHERE NOT EXISTS (SELECT 1 FROM public.admin_allowlist WHERE lower(email) = 'earljhensenalanzalon@gmail.com');

-- 6. allowlist management functions (admin only)
CREATE OR REPLACE FUNCTION public.admin_list_allowlist()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id,
      'email', a.email,
      'is_active', a.is_active,
      'created_at', a.created_at,
      'has_account', u.id is not null,
      'email_confirmed', u.email_confirmed_at is not null,
      'is_admin', exists (select 1 from public.user_roles r where r.user_id = u.id and r.role = 'admin'),
      'is_self', u.id = auth.uid()
    ) order by a.created_at)
    from public.admin_allowlist a
    left join auth.users u on lower(u.email) = lower(a.email)
  ), '[]'::jsonb);
end; $$;

CREATE OR REPLACE FUNCTION public.admin_add_allowlisted_email(p_email text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
declare v_email text := lower(trim(coalesce(p_email, '')));
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_EMAIL'; end if;
  insert into public.admin_allowlist (email, is_active, invited_by)
  values (v_email, true, auth.uid())
  on conflict (lower(email)) do update set is_active = true, updated_at = now();
  perform public.sync_admin_roles();
  return jsonb_build_object('email', v_email);
end; $$;

CREATE OR REPLACE FUNCTION public.admin_set_allowlist_active(p_id uuid, p_active boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
declare v_email text;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  select lower(email) into v_email from public.admin_allowlist where id = p_id;
  if v_email is null then raise exception 'NOT_FOUND'; end if;
  if p_active = false and exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = v_email)
    then raise exception 'CANNOT_MODIFY_SELF'; end if;
  update public.admin_allowlist set is_active = p_active where id = p_id;
  perform public.sync_admin_roles();
  return jsonb_build_object('is_active', p_active);
end; $$;

CREATE OR REPLACE FUNCTION public.admin_remove_allowlisted_email(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
declare v_email text;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  select lower(email) into v_email from public.admin_allowlist where id = p_id;
  if v_email is null then raise exception 'NOT_FOUND'; end if;
  if exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = v_email)
    then raise exception 'CANNOT_MODIFY_SELF'; end if;
  delete from public.admin_allowlist where id = p_id;
  perform public.sync_admin_roles();
  return jsonb_build_object('removed', true);
end; $$;

-- 7. role sync: admin role exists only for active + email-confirmed allowlisted users
CREATE OR REPLACE FUNCTION public.sync_admin_roles()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
begin
  delete from public.user_roles r
  where r.role = 'admin'
    and not exists (
      select 1 from auth.users u
      join public.admin_allowlist a on lower(a.email) = lower(u.email)
      where u.id = r.user_id and a.is_active and u.email_confirmed_at is not null
    );

  insert into public.user_roles (user_id, role)
  select u.id, 'admin'::public.app_role
  from auth.users u
  join public.admin_allowlist a on lower(a.email) = lower(u.email)
  where a.is_active and u.email_confirmed_at is not null
  on conflict (user_id, role) do nothing;
end; $$;

CREATE OR REPLACE FUNCTION public.claim_admin_access()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
declare v_ok boolean;
begin
  if auth.uid() is null then return false; end if;
  select exists (
    select 1 from auth.users u
    join public.admin_allowlist a on lower(a.email) = lower(u.email)
    where u.id = auth.uid() and a.is_active and u.email_confirmed_at is not null
  ) into v_ok;
  if v_ok then
    insert into public.user_roles (user_id, role) values (auth.uid(), 'admin')
    on conflict (user_id, role) do nothing;
  else
    delete from public.user_roles where user_id = auth.uid() and role = 'admin';
  end if;
  return v_ok;
end; $$;

REVOKE EXECUTE ON FUNCTION public.sync_admin_roles() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_admin_roles() TO service_role;
REVOKE EXECUTE ON FUNCTION public.admin_list_allowlist() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_allowlist() TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.admin_add_allowlisted_email(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_add_allowlisted_email(text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.admin_set_allowlist_active(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_allowlist_active(uuid, boolean) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.admin_remove_allowlisted_email(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_remove_allowlisted_email(uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.claim_admin_access() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.claim_admin_access() TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.my_orders() FROM public, anon;


-- ===== from 20260816115759_28c5f4a9-334d-4555-8d81-624205d2c120.sql =====

-- 1. Enum
do $$ begin
  create type public.sakada_status as enum ('pending','approved','rejected','suspended');
exception when duplicate_object then null; end $$;

-- 2. stores table
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  store_name text not null,
  store_address text,
  contact_number text,
  business_type text,
  notes text,
  sakada_status public.sakada_status not null default 'pending',
  applied_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

revoke all on public.stores from anon, authenticated;
grant select on public.stores to authenticated;
grant insert (store_name, store_address, contact_number, business_type, notes, owner_id) on public.stores to authenticated;
grant update (store_name, store_address, contact_number, business_type, notes) on public.stores to authenticated;
grant all on public.stores to service_role;

alter table public.stores enable row level security;

drop policy if exists stores_owner_read on public.stores;
drop policy if exists stores_owner_read on public.stores;
create policy stores_owner_read on public.stores for select to authenticated using (owner_id = auth.uid());
drop policy if exists stores_admin_read on public.stores;
drop policy if exists stores_admin_read on public.stores;
create policy stores_admin_read on public.stores for select to authenticated using (public.is_admin());
drop policy if exists stores_owner_insert on public.stores;
drop policy if exists stores_owner_insert on public.stores;
create policy stores_owner_insert on public.stores for insert to authenticated
  with check (owner_id = auth.uid() and sakada_status = 'pending');
drop policy if exists stores_owner_update on public.stores;
drop policy if exists stores_owner_update on public.stores;
create policy stores_owner_update on public.stores for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists stores_admin_update on public.stores;
drop policy if exists stores_admin_update on public.stores;
create policy stores_admin_update on public.stores for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.stores_force_pending()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.sakada_status := 'pending';
  new.applied_at := now();
  new.reviewed_at := null;
  new.reviewed_by := null;
  new.review_note := null;
  return new;
end; $$;

drop trigger if exists stores_force_pending_trg on public.stores;
drop trigger if exists stores_force_pending_trg on public.stores;
create trigger stores_force_pending_trg before insert on public.stores
  for each row execute function public.stores_force_pending();

create or replace function public.stores_protect_admin_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    new.sakada_status := old.sakada_status;
    new.applied_at    := old.applied_at;
    new.reviewed_at   := old.reviewed_at;
    new.reviewed_by   := old.reviewed_by;
    new.review_note   := old.review_note;
    new.owner_id      := old.owner_id;
  end if;
  return new;
end; $$;

drop trigger if exists stores_protect_admin_fields_trg on public.stores;
drop trigger if exists stores_protect_admin_fields_trg on public.stores;
create trigger stores_protect_admin_fields_trg before update on public.stores
  for each row execute function public.stores_protect_admin_fields();

drop trigger if exists update_stores_updated_at on public.stores;
drop trigger if exists update_stores_updated_at on public.stores;
create trigger update_stores_updated_at before update on public.stores
  for each row execute function public.update_updated_at_column();

-- 3. products / orders columns
alter table public.products add column if not exists sakada_price_cents bigint;
alter table public.products drop constraint if exists products_sakada_price_nonneg;
alter table public.products drop constraint if exists products_sakada_price_nonneg;
alter table public.products add constraint products_sakada_price_nonneg check (sakada_price_cents is null or sakada_price_cents >= 0);

alter table public.orders add column if not exists store_id uuid references public.stores(id);
alter table public.orders add column if not exists store_name_snapshot text;
alter table public.orders add column if not exists pricing_mode text not null default 'regular';
alter table public.orders drop constraint if exists orders_pricing_mode_check;
alter table public.orders drop constraint if exists orders_pricing_mode_check;
alter table public.orders add constraint orders_pricing_mode_check check (pricing_mode in ('regular','sakada'));

-- 4. Remove inventory architecture
drop function if exists public.admin_adjust_stock(uuid, integer, text);
drop table if exists public.inventory_adjustments;
drop type if exists public.adjustment_reason;

alter table public.products
  drop column if exists sku,
  drop column if exists barcode,
  drop column if exists stock_qty,
  drop column if exists cost_price_cents,
  drop column if exists unit,
  drop column if exists description;

alter table public.store_settings drop column if exists low_stock_threshold;

-- 5. SAKADA price isolation (column-level grants)
revoke all on public.products from anon, authenticated;
grant select (id, name, slug, category_id, price_cents, image_url, is_active, created_at, updated_at)
  on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;
grant all on public.products to service_role;

-- 6. Functions
create or replace function public.has_sakada()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.stores s where s.owner_id = auth.uid() and s.sakada_status = 'approved')
$$;

create or replace function public.my_store()
returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(s) from public.stores s where s.owner_id = auth.uid()
$$;

create or replace function public.apply_for_store(
  p_store_name text, p_store_address text, p_contact_number text,
  p_business_type text, p_notes text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_status public.sakada_status;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if coalesce(trim(p_store_name),'') = '' then raise exception 'INVALID_STORE_NAME'; end if;

  select id, sakada_status into v_id, v_status from public.stores where owner_id = auth.uid();

  if v_id is null then
    insert into public.stores (owner_id, store_name, store_address, contact_number, business_type, notes)
    values (auth.uid(), trim(p_store_name), nullif(trim(coalesce(p_store_address,'')),''),
            nullif(trim(coalesce(p_contact_number,'')),''), nullif(trim(coalesce(p_business_type,'')),''),
            nullif(trim(coalesce(p_notes,'')),''))
    returning id into v_id;
  else
    if v_status = 'suspended' then raise exception 'STORE_SUSPENDED'; end if;
    update public.stores set
      store_name = trim(p_store_name),
      store_address = nullif(trim(coalesce(p_store_address,'')),''),
      contact_number = nullif(trim(coalesce(p_contact_number,'')),''),
      business_type = nullif(trim(coalesce(p_business_type,'')),''),
      notes = nullif(trim(coalesce(p_notes,'')),''),
      sakada_status = case when v_status = 'rejected' then 'pending'::public.sakada_status else v_status end,
      applied_at = case when v_status = 'rejected' then now() else applied_at end
    where id = v_id;
  end if;

  return public.my_store();
end; $$;

create or replace function public.get_catalog(p_slug text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'slug', p.slug,
    'category_id', p.category_id,
    'image_url', p.image_url,
    'effective_price_cents', case when public.has_sakada()
      then coalesce(p.sakada_price_cents, p.price_cents) else p.price_cents end,
    'is_sakada_price', public.has_sakada() and p.sakada_price_cents is not null
  ) order by p.name), '[]'::jsonb)
  from public.products p
  where p.is_active = true and (p_slug is null or p.slug = p_slug)
$$;

create or replace function public.admin_list_products()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'slug', p.slug, 'category_id', p.category_id,
    'price_cents', p.price_cents, 'sakada_price_cents', p.sakada_price_cents,
    'image_url', p.image_url, 'is_active', p.is_active
  ) order by p.name) from public.products p), '[]'::jsonb);
end; $$;

create or replace function public.admin_list_stores()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  return coalesce((select jsonb_agg(to_jsonb(s) order by s.applied_at desc) from public.stores s), '[]'::jsonb);
end; $$;

create or replace function public.admin_review_store(p_store_id uuid, p_status public.sakada_status, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  update public.stores set sakada_status = p_status, reviewed_at = now(), reviewed_by = auth.uid(),
    review_note = nullif(trim(coalesce(p_note,'')),'')
  where id = p_store_id returning to_jsonb(stores.*) into v;
  if v is null then raise exception 'NOT_FOUND'; end if;
  return v;
end; $$;

-- 7. place_order rewrite (no stock)
create or replace function public.place_order(
  p_customer_name text, p_mobile text, p_email text, p_notes text,
  p_items jsonb, p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_order_id uuid; v_token text; v_number text;
  v_subtotal bigint := 0; v_item jsonb; v_qty int;
  v_prod public.products%rowtype; v_line bigint; v_price bigint;
  v_uid uuid := auth.uid();
  v_store_id uuid; v_store_name text; v_mode text := 'regular';
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select id, access_token into v_order_id, v_token from public.orders where idempotency_key = p_idempotency_key;
    if v_order_id is not null then
      return jsonb_build_object('order_number', (select order_number from public.orders where id = v_order_id), 'access_token', v_token);
    end if;
  end if;

  if coalesce(trim(p_customer_name), '') = '' then raise exception 'INVALID_NAME'; end if;
  if coalesce(trim(p_mobile), '') = '' then raise exception 'INVALID_MOBILE'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'EMPTY_CART'; end if;

  select s.id, s.store_name into v_store_id, v_store_name
    from public.stores s where s.owner_id = v_uid and s.sakada_status = 'approved';
  if v_store_id is not null then v_mode := 'sakada'; end if;

  v_number := public.next_order_number();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.orders (order_number, access_token, customer_id, customer_name, mobile, email, notes,
                             idempotency_key, store_id, store_name_snapshot, pricing_mode)
  values (v_number, v_token, v_uid, trim(p_customer_name), trim(p_mobile),
          nullif(trim(coalesce(p_email,'')), ''), nullif(trim(coalesce(p_notes,'')), ''),
          nullif(p_idempotency_key, ''), v_store_id, v_store_name, v_mode)
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::int;
    if v_qty is null or v_qty <= 0 or v_qty > 999 then raise exception 'INVALID_QUANTITY'; end if;

    select * into v_prod from public.products
      where id = (v_item->>'product_id')::uuid and is_active = true;
    if v_prod.id is null then raise exception 'UNAVAILABLE_ITEM'; end if;

    v_price := case when v_mode = 'sakada' then coalesce(v_prod.sakada_price_cents, v_prod.price_cents)
                    else v_prod.price_cents end;
    v_line := v_price * v_qty;
    v_subtotal := v_subtotal + v_line;

    insert into public.order_items (order_id, product_id, product_name, unit_price_cents, quantity, line_total_cents)
    values (v_order_id, v_prod.id, v_prod.name, v_price, v_qty, v_line);
  end loop;

  update public.orders set subtotal_cents = v_subtotal, total_cents = v_subtotal where id = v_order_id;
  insert into public.order_status_history (order_id, status, note) values (v_order_id, 'pending', 'Order placed');

  return jsonb_build_object('order_number', v_number, 'access_token', v_token);
end; $$;

-- 8. admin_cancel_order rewrite (no stock restoration)
create or replace function public.admin_cancel_order(p_order_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_current public.order_status;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  select status into v_current from public.orders where id = p_order_id for update;
  if v_current is null then raise exception 'NOT_FOUND'; end if;
  if v_current not in ('pending','confirmed','preparing','ready') then raise exception 'NOT_CANCELLABLE'; end if;

  update public.orders set status = 'cancelled', cancelled_at = now()
    where id = p_order_id and status <> 'cancelled';
  if not found then raise exception 'NOT_CANCELLABLE'; end if;

  insert into public.order_status_history (order_id, status, note, changed_by)
  values (p_order_id, 'cancelled', nullif(trim(coalesce(p_note,'')), ''), auth.uid());

  return jsonb_build_object('status', 'cancelled');
end; $$;

-- 9. Backfill
update public.orders set pricing_mode = 'regular' where pricing_mode is null;


-- ===== from 20260816223431_ccb4eaef-48c3-44ef-a75f-b4acbd5f7af0.sql =====

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure::text as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

-- Public storefront routines (anonymous browsing allowed)
grant execute on function public.get_catalog(text) to anon, authenticated;
grant execute on function public.get_public_store_settings() to anon, authenticated;
grant execute on function public.get_order_by_token(text, text) to anon, authenticated;
grant execute on function public.lookup_order(text, text) to anon, authenticated;

-- Signed-in user routines
grant execute on function public.place_order(text, text, text, text, jsonb, text) to authenticated;
grant execute on function public.my_orders() to authenticated;
grant execute on function public.my_store() to authenticated;
grant execute on function public.apply_for_store(text, text, text, text, text) to authenticated;
grant execute on function public.claim_admin_access() to authenticated;
grant execute on function public.has_role(uuid, public.app_role) to authenticated;
grant execute on function public.is_admin() to authenticated;

-- Admin routines (each re-checks admin role internally)
grant execute on function public.admin_add_allowlisted_email(text) to authenticated;
grant execute on function public.admin_remove_allowlisted_email(uuid) to authenticated;
grant execute on function public.admin_set_allowlist_active(uuid, boolean) to authenticated;
grant execute on function public.admin_list_allowlist() to authenticated;
grant execute on function public.admin_list_products() to authenticated;
grant execute on function public.admin_list_stores() to authenticated;
grant execute on function public.admin_review_store(uuid, public.sakada_status, text) to authenticated;
grant execute on function public.admin_change_order_status(uuid, public.order_status, text) to authenticated;
grant execute on function public.admin_cancel_order(uuid, text) to authenticated;


-- ===== from 20260817235601_8a9ca6df-47d4-46a1-aa87-fcaf0f65067e.sql =====

-- 1. Hide sakada_price_cents from the Data API (column-level SELECT grants)
REVOKE SELECT ON public.products FROM anon, authenticated;
GRANT SELECT (id, name, slug, category_id, price_cents, image_url, is_active, created_at, updated_at)
  ON public.products TO anon, authenticated;
GRANT ALL ON public.products TO service_role;

-- 2. get_catalog also returns the regular price so approved stores can see the strike-through
CREATE OR REPLACE FUNCTION public.get_catalog(p_slug text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'slug', p.slug,
    'category_id', p.category_id,
    'image_url', p.image_url,
    'regular_price_cents', p.price_cents,
    'effective_price_cents', case when public.has_sakada()
      then coalesce(p.sakada_price_cents, p.price_cents) else p.price_cents end,
    'is_sakada_price', public.has_sakada() and p.sakada_price_cents is not null
      and p.sakada_price_cents < p.price_cents
  ) order by p.name), '[]'::jsonb)
  from public.products p
  where p.is_active = true and (p_slug is null or p.slug = p_slug)
$function$;

-- 3. admin_list_stores includes owner contact info for review
CREATE OR REPLACE FUNCTION public.admin_list_stores()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(s) || jsonb_build_object(
      'owner_name', pr.full_name,
      'owner_email', coalesce(pr.email, u.email),
      'owner_mobile', pr.mobile
    ) order by s.applied_at desc)
    from public.stores s
    left join public.profiles pr on pr.id = s.owner_id
    left join auth.users u on u.id = s.owner_id
  ), '[]'::jsonb);
end; $function$;


-- ===== from 20260818001630_5077d25c-92c2-4a41-8ff9-7e36e06a2f41.sql =====

alter table public.profiles add column if not exists last_full_auth_at timestamptz;
update public.profiles set last_full_auth_at = now() where last_full_auth_at is null;

create or replace function public.full_auth_valid(_user_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = _user_id
      and p.last_full_auth_at is not null
      and p.last_full_auth_at > (now() - interval '2 months')
  )
$$;

create or replace function public.record_full_verification(p_full_name text default null, p_mobile text default null, p_email text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_email text; v_phone text;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  select u.email, u.phone into v_email, v_phone from auth.users u where u.id = v_uid;

  insert into public.profiles (id, full_name, email, mobile, last_full_auth_at)
  values (
    v_uid,
    nullif(trim(coalesce(p_full_name,'')),''),
    coalesce(nullif(trim(coalesce(p_email,'')),''), v_email),
    coalesce(nullif(trim(coalesce(p_mobile,'')),''), nullif(v_phone,'')),
    now()
  )
  on conflict (id) do update set
    full_name = coalesce(nullif(trim(coalesce(p_full_name,'')),''), public.profiles.full_name),
    email = coalesce(nullif(trim(coalesce(p_email,'')),''), public.profiles.email, v_email),
    mobile = coalesce(nullif(trim(coalesce(p_mobile,'')),''), public.profiles.mobile, nullif(v_phone,'')),
    last_full_auth_at = now();

  return jsonb_build_object('last_full_auth_at', now(), 'expires_at', now() + interval '2 months');
end; $$;

create or replace function public.my_auth_status()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'mobile', p.mobile,
    'last_full_auth_at', p.last_full_auth_at,
    'expires_at', p.last_full_auth_at + interval '2 months',
    'valid', p.last_full_auth_at is not null and p.last_full_auth_at > (now() - interval '2 months')
  )
  from public.profiles p where p.id = auth.uid()
$$;

revoke all on function public.full_auth_valid(uuid) from public;
revoke all on function public.record_full_verification(text, text, text) from public;
revoke all on function public.my_auth_status() from public;
grant execute on function public.record_full_verification(text, text, text) to authenticated;
grant execute on function public.my_auth_status() to authenticated;
grant execute on function public.full_auth_valid(uuid) to authenticated, service_role;

create or replace function public.place_order(p_customer_name text, p_mobile text, p_email text, p_notes text, p_items jsonb, p_idempotency_key text)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_order_id uuid; v_token text; v_number text;
  v_subtotal bigint := 0; v_item jsonb; v_qty int;
  v_prod public.products%rowtype; v_line bigint; v_price bigint;
  v_uid uuid := auth.uid();
  v_store_id uuid; v_store_name text; v_mode text := 'regular';
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.full_auth_valid(v_uid) then raise exception 'REAUTH_REQUIRED'; end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select id, access_token into v_order_id, v_token from public.orders where idempotency_key = p_idempotency_key;
    if v_order_id is not null then
      return jsonb_build_object('order_number', (select order_number from public.orders where id = v_order_id), 'access_token', v_token);
    end if;
  end if;

  if coalesce(trim(p_customer_name), '') = '' then raise exception 'INVALID_NAME'; end if;
  if coalesce(trim(p_mobile), '') = '' then raise exception 'INVALID_MOBILE'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'EMPTY_CART'; end if;

  select s.id, s.store_name into v_store_id, v_store_name
    from public.stores s where s.owner_id = v_uid and s.sakada_status = 'approved';
  if v_store_id is not null then v_mode := 'sakada'; end if;

  v_number := public.next_order_number();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.orders (order_number, access_token, customer_id, customer_name, mobile, email, notes,
                             idempotency_key, store_id, store_name_snapshot, pricing_mode)
  values (v_number, v_token, v_uid, trim(p_customer_name), trim(p_mobile),
          nullif(trim(coalesce(p_email,'')), ''), nullif(trim(coalesce(p_notes,'')), ''),
          nullif(p_idempotency_key, ''), v_store_id, v_store_name, v_mode)
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::int;
    if v_qty is null or v_qty <= 0 or v_qty > 999 then raise exception 'INVALID_QUANTITY'; end if;

    select * into v_prod from public.products
      where id = (v_item->>'product_id')::uuid and is_active = true;
    if v_prod.id is null then raise exception 'UNAVAILABLE_ITEM'; end if;

    v_price := case when v_mode = 'sakada' then coalesce(v_prod.sakada_price_cents, v_prod.price_cents)
                    else v_prod.price_cents end;
    v_line := v_price * v_qty;
    v_subtotal := v_subtotal + v_line;

    insert into public.order_items (order_id, product_id, product_name, unit_price_cents, quantity, line_total_cents)
    values (v_order_id, v_prod.id, v_prod.name, v_price, v_qty, v_line);
  end loop;

  update public.orders set subtotal_cents = v_subtotal, total_cents = v_subtotal where id = v_order_id;
  insert into public.order_status_history (order_id, status, note) values (v_order_id, 'pending', 'Order placed');

  return jsonb_build_object('order_number', v_number, 'access_token', v_token);
end; $function$;


-- ===== from 20260818011522_9e1b243b-1656-4c53-a352-be47bde9bee9.sql =====

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  audience text not null check (audience in ('customer','admin')),
  kind text not null check (kind in ('new_order','order_status','sakada_application')),
  event_key text not null unique,
  title text not null,
  body text not null,
  order_id uuid references public.orders(id) on delete cascade,
  order_number text,
  store_id uuid references public.stores(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_recipient_created_idx
  on public.notifications (recipient_id, created_at desc);

grant select, update on public.notifications to authenticated;
grant all on public.notifications to service_role;

alter table public.notifications enable row level security;

drop policy if exists notifications_select_own on public.notifications;
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated using (recipient_id = auth.uid());

drop policy if exists notifications_update_own on public.notifications;
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

alter table public.notifications replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    execute 'alter publication supabase_realtime add table public.notifications';
  end if;
end $$;

-- Order events: reuse the existing status-history engine as the single source of truth.
create or replace function public.notify_order_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.orders%rowtype;
  v_items int;
  v_mode text;
  v_store text;
  v_body text;
  v_title text;
begin
  select * into o from public.orders where id = new.order_id;
  if o.id is null then return new; end if;

  if new.status = 'pending' then
    select count(*)::int into v_items from public.order_items i where i.order_id = o.id;
    v_mode := case when o.pricing_mode = 'sakada' then 'SAKADA' else 'REGULAR' end;
    v_store := coalesce(o.store_name_snapshot, '—');

    insert into public.notifications (recipient_id, audience, kind, event_key, title, body,
                                      order_id, order_number, data)
    select r.user_id, 'admin', 'new_order',
           'order_new:' || o.id::text || ':' || r.user_id::text,
           'NEW ORDER RECEIVED',
           o.order_number || ' · ' || o.customer_name || ' · ' || v_mode || ' · '
             || v_items::text || ' item' || case when v_items = 1 then '' else 's' end
             || ' · PHP ' || to_char(o.total_cents / 100.0, 'FM999999990.00'),
           o.id, o.order_number,
           jsonb_build_object('store_name', v_store, 'customer_name', o.customer_name,
                              'pricing_mode', lower(v_mode), 'item_count', v_items,
                              'total_cents', o.total_cents)
    from public.user_roles r
    where r.role = 'admin'
    on conflict (event_key) do nothing;

    return new;
  end if;

  if o.customer_id is null then return new; end if;

  v_title := case new.status
    when 'confirmed' then 'Order accepted'
    when 'preparing' then 'Order being prepared'
    when 'ready'     then 'Order ready for pickup'
    when 'completed' then 'Order completed'
    when 'cancelled' then 'Order cancelled'
    else null end;

  v_body := case new.status
    when 'confirmed' then 'Your order has been accepted.'
    when 'preparing' then 'Your order is now being prepared.'
    when 'ready'     then 'Your order is ready for pickup.'
    when 'completed' then 'Your order has been completed. Thank you for ordering from De Silva Mini Mart!'
    when 'cancelled' then 'Your order has been cancelled.'
    else null end;

  if v_title is null then return new; end if;

  insert into public.notifications (recipient_id, audience, kind, event_key, title, body,
                                    order_id, order_number, data)
  values (o.customer_id, 'customer', 'order_status',
          'order_status:' || new.id::text, v_title, v_body,
          o.id, o.order_number, jsonb_build_object('status', new.status))
  on conflict (event_key) do nothing;

  return new;
end $$;

drop trigger if exists notify_order_event_trg on public.order_status_history;
drop trigger if exists notify_order_event_trg on public.order_status_history;
create trigger notify_order_event_trg
after insert on public.order_status_history
for each row execute function public.notify_order_event();

-- SAKADA applications (new + re-submission after rejection)
create or replace function public.notify_sakada_application()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and not (new.sakada_status = 'pending' and old.sakada_status is distinct from 'pending') then
    return new;
  end if;

  insert into public.notifications (recipient_id, audience, kind, event_key, title, body, store_id, data)
  select r.user_id, 'admin', 'sakada_application',
         'sakada:' || new.id::text || ':' || extract(epoch from new.applied_at)::bigint::text || ':' || r.user_id::text,
         'NEW SAKADA APPLICATION',
         new.store_name || ' · ' || coalesce(new.business_type, 'Business type not set')
           || ' · ' || coalesce(new.contact_number, 'No contact number'),
         new.id,
         jsonb_build_object('store_name', new.store_name, 'store_address', new.store_address,
                            'contact_number', new.contact_number, 'business_type', new.business_type,
                            'notes', new.notes)
  from public.user_roles r
  where r.role = 'admin'
  on conflict (event_key) do nothing;

  return new;
end $$;

drop trigger if exists notify_sakada_application_insert_trg on public.stores;
drop trigger if exists notify_sakada_application_insert_trg on public.stores;
create trigger notify_sakada_application_insert_trg
after insert on public.stores
for each row execute function public.notify_sakada_application();

drop trigger if exists notify_sakada_application_update_trg on public.stores;
drop trigger if exists notify_sakada_application_update_trg on public.stores;
create trigger notify_sakada_application_update_trg
after update of sakada_status on public.stores
for each row execute function public.notify_sakada_application();

revoke all on function public.notify_order_event() from public;
revoke all on function public.notify_sakada_application() from public;


-- [skipped test-only migration 20260818011822_5b1856ea-de43-4208-a4d5-dfe73148bddb.sql]


-- [skipped test-only migration 20260818011845_e8633cee-5e07-46ca-b3c8-9a4c75f3fd2e.sql]


-- [skipped test-only migration 20260818011859_129d1d10-3412-439c-9c03-c6b82530f79b.sql]


-- ===== from 20260818022429_c22b978a-bfa3-4a11-9f3b-fe7e0f0e18fc.sql =====

insert into public.admin_allowlist (email, is_active)
values ('a-de-silva-mini-mart@desilva.local', true)
on conflict do nothing;

select public.sync_admin_roles();

grant execute on function public.sync_admin_roles() to service_role;


-- ===== from 20260819055750_59824eff-9bef-452d-87c8-56606d837989.sql =====

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS product_code text,
  ADD COLUMN IF NOT EXISTS barcode text,
  ADD COLUMN IF NOT EXISTS stock_qty integer,
  ADD COLUMN IF NOT EXISTS unit text,
  ADD COLUMN IF NOT EXISTS description text;

UPDATE public.products
SET product_code = 'P-' || upper(substr(replace(id::text,'-',''), 1, 8))
WHERE product_code IS NULL OR btrim(product_code) = '';

CREATE UNIQUE INDEX IF NOT EXISTS products_product_code_key
  ON public.products (lower(btrim(product_code)))
  WHERE product_code IS NOT NULL;

CREATE OR REPLACE FUNCTION public.admin_list_products()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'slug', p.slug, 'category_id', p.category_id,
    'price_cents', p.price_cents, 'sakada_price_cents', p.sakada_price_cents,
    'image_url', p.image_url, 'is_active', p.is_active,
    'product_code', p.product_code, 'barcode', p.barcode,
    'stock_qty', p.stock_qty, 'unit', p.unit, 'description', p.description
  ) order by p.name) from public.products p), '[]'::jsonb);
end; $function$;


-- ===== from 20260819055807_68babb0f-8d9c-4b3b-875e-a85e519608ea.sql =====

REVOKE EXECUTE ON FUNCTION public.admin_list_products() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_products() TO authenticated;


-- ===== from 20260819055957_331a3a97-f1cb-4cf7-b01a-fea968a2ac22.sql =====

CREATE OR REPLACE FUNCTION public.products_set_code()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
begin
  if new.product_code is null or btrim(new.product_code) = '' then
    new.product_code := 'P-' || upper(substr(replace(new.id::text,'-',''), 1, 8));
  end if;
  return new;
end; $$;

DROP TRIGGER IF EXISTS products_set_code_trg ON public.products;
drop trigger if exists products_set_code_trg on public.products;
CREATE TRIGGER products_set_code_trg
BEFORE INSERT ON public.products
FOR EACH ROW EXECUTE FUNCTION public.products_set_code();


-- ===== from 20260908002005_ecf64d05-5533-4c89-a6ee-bd760347c371.sql =====

-- 1. stock restoration guard
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS stock_restored_at timestamptz;

-- 2. unique product codes going forward (verified: no existing duplicates)
CREATE UNIQUE INDEX IF NOT EXISTS products_product_code_key
  ON public.products (lower(product_code)) WHERE product_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS products_name_trgm_idx ON public.products (lower(name));
CREATE INDEX IF NOT EXISTS products_active_name_idx ON public.products (is_active, name);

-- 3. place_order with atomic stock validation + deduction
CREATE OR REPLACE FUNCTION public.place_order(p_customer_name text, p_mobile text, p_email text, p_notes text, p_items jsonb, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_order_id uuid; v_token text; v_number text;
  v_subtotal bigint := 0; v_item jsonb; v_qty int;
  v_prod public.products%rowtype; v_line bigint; v_price bigint;
  v_uid uuid := auth.uid();
  v_store_id uuid; v_store_name text; v_mode text := 'regular';
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.full_auth_valid(v_uid) then raise exception 'REAUTH_REQUIRED'; end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select id, access_token into v_order_id, v_token from public.orders where idempotency_key = p_idempotency_key;
    if v_order_id is not null then
      return jsonb_build_object('order_number', (select order_number from public.orders where id = v_order_id), 'access_token', v_token);
    end if;
  end if;

  if coalesce(trim(p_customer_name), '') = '' then raise exception 'INVALID_NAME'; end if;
  if coalesce(trim(p_mobile), '') = '' then raise exception 'INVALID_MOBILE'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'EMPTY_CART'; end if;

  select s.id, s.store_name into v_store_id, v_store_name
    from public.stores s where s.owner_id = v_uid and s.sakada_status = 'approved';
  if v_store_id is not null then v_mode := 'sakada'; end if;

  v_number := public.next_order_number();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.orders (order_number, access_token, customer_id, customer_name, mobile, email, notes,
                             idempotency_key, store_id, store_name_snapshot, pricing_mode)
  values (v_number, v_token, v_uid, trim(p_customer_name), trim(p_mobile),
          nullif(trim(coalesce(p_email,'')), ''), nullif(trim(coalesce(p_notes,'')), ''),
          nullif(p_idempotency_key, ''), v_store_id, v_store_name, v_mode)
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::int;
    if v_qty is null or v_qty <= 0 or v_qty > 999 then raise exception 'INVALID_QUANTITY'; end if;

    -- lock the product row so concurrent orders cannot oversell
    select * into v_prod from public.products
      where id = (v_item->>'product_id')::uuid and is_active = true
      for update;
    if v_prod.id is null then raise exception 'UNAVAILABLE_ITEM'; end if;

    -- stock_qty IS NULL => not stock tracked (legacy products stay orderable)
    if v_prod.stock_qty is not null then
      if v_prod.stock_qty <= 0 then
        raise exception 'OUT_OF_STOCK:%', v_prod.name;
      end if;
      if v_prod.stock_qty < v_qty then
        raise exception 'INSUFFICIENT_STOCK:%:%', v_prod.name, v_prod.stock_qty;
      end if;
      update public.products set stock_qty = stock_qty - v_qty, updated_at = now()
        where id = v_prod.id;
    end if;

    v_price := case when v_mode = 'sakada' then coalesce(v_prod.sakada_price_cents, v_prod.price_cents)
                    else v_prod.price_cents end;
    v_line := v_price * v_qty;
    v_subtotal := v_subtotal + v_line;

    insert into public.order_items (order_id, product_id, product_name, sku, unit, unit_price_cents, quantity, line_total_cents)
    values (v_order_id, v_prod.id, v_prod.name, v_prod.product_code, v_prod.unit, v_price, v_qty, v_line);
  end loop;

  update public.orders set subtotal_cents = v_subtotal, total_cents = v_subtotal where id = v_order_id;
  insert into public.order_status_history (order_id, status, note) values (v_order_id, 'pending', 'Order placed');

  return jsonb_build_object('order_number', v_number, 'access_token', v_token);
end; $function$;

-- 4. cancellation restores tracked stock exactly once
CREATE OR REPLACE FUNCTION public.admin_cancel_order(p_order_id uuid, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_current public.order_status; v_restored timestamptz;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  select status, stock_restored_at into v_current, v_restored
    from public.orders where id = p_order_id for update;
  if v_current is null then raise exception 'NOT_FOUND'; end if;
  if v_current not in ('pending','confirmed','preparing','ready') then raise exception 'NOT_CANCELLABLE'; end if;

  update public.orders set status = 'cancelled', cancelled_at = now()
    where id = p_order_id and status <> 'cancelled';
  if not found then raise exception 'NOT_CANCELLABLE'; end if;

  if v_restored is null then
    update public.products p
      set stock_qty = p.stock_qty + oi.quantity, updated_at = now()
      from public.order_items oi
      where oi.order_id = p_order_id and oi.product_id = p.id and p.stock_qty is not null;
    update public.orders set stock_restored_at = now() where id = p_order_id;
  end if;

  insert into public.order_status_history (order_id, status, note, changed_by)
  values (p_order_id, 'cancelled', nullif(trim(coalesce(p_note,'')), ''), auth.uid());

  return jsonb_build_object('status', 'cancelled');
end; $function$;

-- 5. simplified workflow: pending -> preparing -> ready -> completed (legacy confirmed -> preparing)
CREATE OR REPLACE FUNCTION public.admin_change_order_status(p_order_id uuid, p_next order_status, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_current public.order_status; v_allowed boolean := false;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  select status into v_current from public.orders where id = p_order_id for update;
  if v_current is null then raise exception 'NOT_FOUND'; end if;

  if p_next = 'cancelled' then raise exception 'USE_CANCEL_FUNCTION'; end if;

  v_allowed := (v_current = 'pending'   and p_next = 'preparing')
            or (v_current = 'confirmed' and p_next = 'preparing')
            or (v_current = 'preparing' and p_next = 'ready')
            or (v_current = 'ready'     and p_next = 'completed');

  if not v_allowed then raise exception 'INVALID_TRANSITION'; end if;

  update public.orders set status = p_next where id = p_order_id and status = v_current;
  if not found then raise exception 'INVALID_TRANSITION'; end if;

  insert into public.order_status_history (order_id, status, note, changed_by)
  values (p_order_id, p_next, nullif(trim(coalesce(p_note,'')), ''), auth.uid());

  return jsonb_build_object('status', p_next);
end; $function$;

-- 6. paged + server-side searched catalog
CREATE OR REPLACE FUNCTION public.get_catalog_page(
  p_search text DEFAULT NULL,
  p_category uuid DEFAULT NULL,
  p_limit int DEFAULT 500,
  p_offset int DEFAULT 0
)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sakada boolean := public.has_sakada();
  v_q text := nullif(trim(coalesce(p_search, '')), '');
  v_limit int := least(greatest(coalesce(p_limit, 500), 1), 500);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_items jsonb;
begin
  select count(*) into v_total
  from public.products p
  where p.is_active = true
    and (p_category is null or p.category_id = p_category)
    and (v_q is null or (
      p.name ilike '%'||v_q||'%' or p.product_code ilike '%'||v_q||'%'
      or p.barcode ilike '%'||v_q||'%' or p.description ilike '%'||v_q||'%'
      or p.unit ilike '%'||v_q||'%'));

  select coalesce(jsonb_agg(row_to_json(t) order by t.name), '[]'::jsonb) into v_items
  from (
    select p.id, p.name, p.slug, p.category_id, p.image_url, p.unit, p.stock_qty,
           p.price_cents as regular_price_cents,
           case when v_sakada then coalesce(p.sakada_price_cents, p.price_cents) else p.price_cents end as effective_price_cents,
           (v_sakada and p.sakada_price_cents is not null and p.sakada_price_cents < p.price_cents) as is_sakada_price
    from public.products p
    where p.is_active = true
      and (p_category is null or p.category_id = p_category)
      and (v_q is null or (
        p.name ilike '%'||v_q||'%' or p.product_code ilike '%'||v_q||'%'
        or p.barcode ilike '%'||v_q||'%' or p.description ilike '%'||v_q||'%'
        or p.unit ilike '%'||v_q||'%'))
    order by p.name
    limit v_limit offset v_offset
  ) t;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
end; $function$;

-- 7. single product + small related set
CREATE OR REPLACE FUNCTION public.get_product_detail(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sakada boolean := public.has_sakada();
  v_product jsonb; v_cat uuid; v_id uuid; v_related jsonb;
begin
  select to_jsonb(t), t.category_id, t.id into v_product, v_cat, v_id
  from (
    select p.id, p.name, p.slug, p.category_id, p.image_url, p.unit, p.stock_qty, p.description,
           p.price_cents as regular_price_cents,
           case when v_sakada then coalesce(p.sakada_price_cents, p.price_cents) else p.price_cents end as effective_price_cents,
           (v_sakada and p.sakada_price_cents is not null and p.sakada_price_cents < p.price_cents) as is_sakada_price
    from public.products p where p.is_active = true and p.slug = p_slug limit 1
  ) t;

  if v_product is null then
    return jsonb_build_object('product', null, 'related', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into v_related
  from (
    select p.id, p.name, p.slug, p.category_id, p.image_url, p.unit, p.stock_qty,
           p.price_cents as regular_price_cents,
           case when v_sakada then coalesce(p.sakada_price_cents, p.price_cents) else p.price_cents end as effective_price_cents,
           (v_sakada and p.sakada_price_cents is not null and p.sakada_price_cents < p.price_cents) as is_sakada_price
    from public.products p
    where p.is_active = true and p.id <> v_id
      and (v_cat is null or p.category_id = v_cat)
    order by p.name limit 4
  ) r;

  return jsonb_build_object('product', v_product, 'related', v_related);
end; $function$;

-- 8. admin data quality reports
CREATE OR REPLACE FUNCTION public.admin_duplicate_products()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_rows jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  select coalesce(jsonb_agg(g order by g->>'normalized_name'), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
      'normalized_name', norm,
      'count', count(*),
      'items', jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'product_code', product_code, 'barcode', barcode,
        'price_cents', price_cents, 'sakada_price_cents', sakada_price_cents,
        'stock_qty', stock_qty, 'is_active', is_active))
    ) as g
    from (
      select id, name, product_code, barcode, price_cents, sakada_price_cents, stock_qty, is_active,
             lower(regexp_replace(name, '\s+', ' ', 'g')) as norm
      from public.products
    ) s
    group by norm having count(*) > 1
  ) d;
  return v_rows;
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_data_quality()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  return jsonb_build_object(
    'total_products', (select count(*) from public.products),
    'active_products', (select count(*) from public.products where is_active),
    'zero_price', (select count(*) from public.products where price_cents = 0),
    'missing_stock', (select count(*) from public.products where stock_qty is null),
    'out_of_stock', (select count(*) from public.products where stock_qty is not null and stock_qty <= 0),
    'missing_code', (select count(*) from public.products where product_code is null or product_code = ''),
    'duplicate_name_groups', (select count(*) from (
        select lower(regexp_replace(name, '\s+', ' ', 'g')) n from public.products
        group by 1 having count(*) > 1) x)
  );
end; $function$;

REVOKE ALL ON FUNCTION public.get_catalog_page(text, uuid, int, int) FROM public;
REVOKE ALL ON FUNCTION public.get_product_detail(text) FROM public;
REVOKE ALL ON FUNCTION public.admin_duplicate_products() FROM public;
REVOKE ALL ON FUNCTION public.admin_data_quality() FROM public;
GRANT EXECUTE ON FUNCTION public.get_catalog_page(text, uuid, int, int) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_product_detail(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_duplicate_products() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_data_quality() TO authenticated, service_role;

-- 9. realtime for order updates
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public'
                       and tablename = 'orders') then
    alter publication supabase_realtime add table public.orders;
  end if;
exception when others then null; end $$;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public'
                       and tablename = 'order_status_history') then
    alter publication supabase_realtime add table public.order_status_history;
  end if;
exception when others then null; end $$;


-- ===== from 20260908002111_8c7ac55f-7838-44bb-90aa-b3cf312195b7.sql =====

CREATE OR REPLACE FUNCTION public.price_products(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sakada boolean := public.has_sakada();
  v_rows jsonb;
begin
  if p_ids is null or array_length(p_ids, 1) is null then return '[]'::jsonb; end if;
  if array_length(p_ids, 1) > 200 then raise exception 'TOO_MANY_ITEMS'; end if;

  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v_rows
  from (
    select p.id, p.name, p.slug, p.category_id, p.image_url, p.unit, p.stock_qty, p.is_active,
           p.price_cents as regular_price_cents,
           case when v_sakada then coalesce(p.sakada_price_cents, p.price_cents) else p.price_cents end as effective_price_cents,
           (v_sakada and p.sakada_price_cents is not null and p.sakada_price_cents < p.price_cents) as is_sakada_price
    from public.products p
    where p.id = any(p_ids)
  ) t;

  return v_rows;
end; $function$;

REVOKE ALL ON FUNCTION public.price_products(uuid[]) FROM public;
GRANT EXECUTE ON FUNCTION public.price_products(uuid[]) TO anon, authenticated, service_role;


-- ===== from 20260908004402_59b1f0b2-ec3b-4a7b-8ecd-c10741ee1ed2.sql =====

CREATE OR REPLACE FUNCTION public.admin_change_order_status(p_order_id uuid, p_next order_status, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_current public.order_status;
  v_target public.order_status;
  v_allowed boolean := false;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  select status into v_current from public.orders where id = p_order_id for update;
  if v_current is null then raise exception 'NOT_FOUND'; end if;

  if p_next = 'cancelled' then raise exception 'USE_CANCEL_FUNCTION'; end if;

  v_target := p_next;

  -- Compatibility: older cached clients still send the retired 'confirmed'
  -- step when accepting a pending order. Store it as 'preparing'.
  if v_current = 'pending' and p_next = 'confirmed' then
    v_target := 'preparing';
  end if;

  v_allowed := (v_current = 'pending'   and v_target = 'preparing')
            or (v_current = 'confirmed' and v_target = 'preparing')
            or (v_current = 'confirmed' and v_target = 'ready')
            or (v_current = 'preparing' and v_target = 'ready')
            or (v_current = 'ready'     and v_target = 'completed');

  if not v_allowed then raise exception 'INVALID_TRANSITION'; end if;

  update public.orders set status = v_target where id = p_order_id and status = v_current;
  if not found then raise exception 'INVALID_TRANSITION'; end if;

  insert into public.order_status_history (order_id, status, note, changed_by)
  values (p_order_id, v_target, nullif(trim(coalesce(p_note,'')), ''), auth.uid());

  return jsonb_build_object('status', v_target);
end; $function$;


-- ===== from 20260908005418_24e9b17a-bef8-4e25-98d7-e7391f5b8a2b.sql =====

create sequence if not exists public.orders_display_seq as bigint start 1;

alter table public.orders add column if not exists display_no bigint;

with ordered as (
  select id, row_number() over (order by created_at asc, order_number asc) as rn
  from public.orders
  where display_no is null
)
update public.orders o
set display_no = ordered.rn
from ordered
where o.id = ordered.id;

select setval('public.orders_display_seq', coalesce((select max(display_no) from public.orders), 0) + 1, false);

alter sequence public.orders_display_seq owned by public.orders.display_no;
alter table public.orders alter column display_no set default nextval('public.orders_display_seq');
alter table public.orders alter column display_no set not null;
create unique index if not exists orders_display_no_key on public.orders(display_no);

create or replace function public.order_public_json(p_order_id uuid)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select jsonb_build_object(
    'order_number', o.order_number,
    'display_no', o.display_no,
    'status', o.status,
    'customer_name', o.customer_name,
    'notes', o.notes,
    'fulfillment_method', o.fulfillment_method,
    'subtotal_cents', o.subtotal_cents,
    'total_cents', o.total_cents,
    'created_at', o.created_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_name', i.product_name,
        'unit', i.unit,
        'quantity', i.quantity,
        'unit_price_cents', i.unit_price_cents,
        'line_total_cents', i.line_total_cents
      ) order by i.product_name)
      from public.order_items i where i.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.orders o where o.id = p_order_id
$function$;

create or replace function public.notify_order_event()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  o public.orders%rowtype;
  v_items int;
  v_mode text;
  v_store text;
  v_body text;
  v_title text;
  v_short text;
begin
  select * into o from public.orders where id = new.order_id;
  if o.id is null then return new; end if;

  v_short := '#' || lpad(o.display_no::text, 4, '0');

  if new.status = 'pending' then
    select count(*)::int into v_items from public.order_items i where i.order_id = o.id;
    v_mode := case when o.pricing_mode = 'sakada' then 'SAKADA' else 'REGULAR' end;
    v_store := coalesce(o.store_name_snapshot, '—');

    insert into public.notifications (recipient_id, audience, kind, event_key, title, body,
                                      order_id, order_number, data)
    select r.user_id, 'admin', 'new_order',
           'order_new:' || o.id::text || ':' || r.user_id::text,
           'NEW ORDER RECEIVED',
           v_short || ' · ' || o.customer_name || ' · ' || v_mode || ' · '
             || v_items::text || ' item' || case when v_items = 1 then '' else 's' end
             || ' · PHP ' || to_char(o.total_cents / 100.0, 'FM999999990.00'),
           o.id, o.order_number,
           jsonb_build_object('store_name', v_store, 'customer_name', o.customer_name,
                              'pricing_mode', lower(v_mode), 'item_count', v_items,
                              'total_cents', o.total_cents, 'display_no', o.display_no)
    from public.user_roles r
    where r.role = 'admin'
    on conflict (event_key) do nothing;

    return new;
  end if;

  if o.customer_id is null then return new; end if;

  v_title := case new.status
    when 'confirmed' then 'Order accepted'
    when 'preparing' then 'Order being prepared'
    when 'ready'     then 'Order ready for pickup'
    when 'completed' then 'Order completed'
    when 'cancelled' then 'Order cancelled'
    else null end;

  v_body := case new.status
    when 'confirmed' then 'Your order has been accepted.'
    when 'preparing' then 'Your order is now being prepared.'
    when 'ready'     then 'Your order is ready for pickup.'
    when 'completed' then 'Your order has been completed. Thank you for ordering from De Silva Mini Mart!'
    when 'cancelled' then 'Your order has been cancelled.'
    else null end;

  if v_title is null then return new; end if;

  insert into public.notifications (recipient_id, audience, kind, event_key, title, body,
                                    order_id, order_number, data)
  values (o.customer_id, 'customer', 'order_status',
          'order_status:' || new.id::text, v_title, v_body,
          o.id, o.order_number, jsonb_build_object('status', new.status, 'display_no', o.display_no))
  on conflict (event_key) do nothing;

  return new;
end $function$;


-- ===== from 20260908012755_fe310efa-1b6f-4dc4-a8c2-2574b55d3bd1.sql =====

CREATE OR REPLACE FUNCTION public.admin_list_products()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'slug', p.slug, 'category_id', p.category_id,
    'price_cents', p.price_cents, 'sakada_price_cents', p.sakada_price_cents,
    'image_url', p.image_url, 'is_active', p.is_active,
    'product_code', p.product_code, 'barcode', p.barcode,
    'stock_qty', p.stock_qty, 'unit', p.unit, 'description', p.description,
    'updated_at', p.updated_at
  ) order by p.name) from public.products p), '[]'::jsonb);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_delete_products(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_deleted uuid[];
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  if p_ids is null or array_length(p_ids, 1) is null then
    return jsonb_build_object('deleted', 0, 'deleted_ids', '[]'::jsonb, 'failed_ids', '[]'::jsonb);
  end if;
  if array_length(p_ids, 1) > 500 then raise exception 'TOO_MANY'; end if;

  with d as (delete from public.products where id = any(p_ids) returning id)
  select coalesce(array_agg(id), '{}') into v_deleted from d;

  return jsonb_build_object(
    'deleted', coalesce(array_length(v_deleted, 1), 0),
    'deleted_ids', to_jsonb(v_deleted),
    'failed_ids', to_jsonb(array(select unnest(p_ids) except select unnest(v_deleted)))
  );
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_strong_duplicates()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_rows jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;

  with base as (
    select p.id, p.name, p.product_code, p.barcode, p.price_cents, p.sakada_price_cents,
           p.stock_qty, p.is_active, p.image_url, p.updated_at,
           lower(regexp_replace(btrim(p.name), '\s+', ' ', 'g')) as norm,
           nullif(btrim(coalesce(p.product_code, '')), '') as code,
           nullif(btrim(coalesce(p.barcode, '')), '') as bc
    from public.products p
  ),
  keyed as (
    select b.*, 'code:' || b.code as gkey, 'product_code' as reason
    from base b where b.code is not null
    union all
    select b.*, 'barcode:' || b.bc || '|' || b.norm as gkey, 'barcode_and_name' as reason
    from base b
    where b.bc is not null
      and b.bc not in ('4800000000000', '4810000000000')
      and b.bc !~ '^0+$'
  ),
  grouped as (
    select gkey, min(reason) as reason, count(*) as cnt
    from keyed group by gkey having count(*) > 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', g.gkey,
      'reason', g.reason,
      'count', g.cnt,
      'items', (
        select jsonb_agg(jsonb_build_object(
          'id', k.id, 'name', k.name, 'product_code', k.product_code, 'barcode', k.barcode,
          'price_cents', k.price_cents, 'sakada_price_cents', k.sakada_price_cents,
          'stock_qty', k.stock_qty, 'is_active', k.is_active,
          'has_image', (k.image_url is not null and btrim(k.image_url) <> ''),
          'updated_at', k.updated_at) order by k.updated_at desc)
        from keyed k where k.gkey = g.gkey
      )
    ) order by g.cnt desc), '[]'::jsonb)
  into v_rows
  from grouped g;

  return v_rows;
end; $function$;

REVOKE ALL ON FUNCTION public.admin_delete_products(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_strong_duplicates() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_products(uuid[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_strong_duplicates() TO authenticated, service_role;


-- ===== from 20260908192423_1d2e78c6-53bf-40a2-bb03-5df6118190ec.sql =====


do $$ begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net unavailable (%); push dispatch trigger will no-op', sqlerrm;
end $$;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  last_success_at timestamptz,
  failure_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);

grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;
alter table public.push_subscriptions enable row level security;

drop policy if exists push_subs_select_own on public.push_subscriptions;

create policy push_subs_select_own on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());
drop policy if exists push_subs_insert_own on public.push_subscriptions;
create policy push_subs_insert_own on public.push_subscriptions
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists push_subs_update_own on public.push_subscriptions;
create policy push_subs_update_own on public.push_subscriptions
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists push_subs_delete_own on public.push_subscriptions;
create policy push_subs_delete_own on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());

drop trigger if exists push_subscriptions_updated_at on public.push_subscriptions;
create trigger push_subscriptions_updated_at before update on public.push_subscriptions
  for each row execute function public.update_updated_at_column();

create table if not exists public.push_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  event_key text not null,
  status text not null default 'sent',
  detail text,
  created_at timestamptz not null default now(),
  unique (notification_id, subscription_id)
);
grant all on public.push_deliveries to service_role;
alter table public.push_deliveries enable row level security;
drop policy if exists push_deliveries_no_client on public.push_deliveries;
create policy push_deliveries_no_client on public.push_deliveries
  for select to authenticated using (false);

create table if not exists public.app_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
grant all on public.app_config to service_role;
alter table public.app_config enable row level security;
drop policy if exists app_config_no_client on public.app_config;
create policy app_config_no_client on public.app_config
  for select to authenticated using (false);

-- push_dispatch_secret is generated fresh. push_dispatch_url is intentionally
-- NOT seeded: after deploying to Vercel, set it to
--   https://<your-domain>/api/public/push/dispatch
-- e.g. insert into public.app_config (key, value)
--      values ('push_dispatch_url', 'https://de-silva-mini-mart.vercel.app/api/public/push/dispatch')
--      on conflict (key) do update set value = excluded.value;
insert into public.app_config (key, value) values
  ('push_dispatch_secret', md5(random()::text || clock_timestamp()::text) || md5(random()::text || clock_timestamp()::text))
on conflict (key) do nothing;

-- Customer-facing SAKADA status notifications (admin ones already exist).
create or replace function public.notify_sakada_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_body text;
begin
  if new.sakada_status is not distinct from old.sakada_status then
    return new;
  end if;

  v_title := case new.sakada_status
    when 'approved'  then 'SAKADA application approved'
    when 'rejected'  then 'SAKADA application rejected'
    when 'suspended' then 'SAKADA access suspended'
    else null end;

  v_body := case new.sakada_status
    when 'approved'  then 'Wholesale pricing is now active for ' || new.store_name || '.'
    when 'rejected'  then 'Your SAKADA application was not approved. Open the app for details.'
    when 'suspended' then 'Wholesale pricing has been paused for ' || new.store_name || '.'
    else null end;

  if v_title is null then return new; end if;

  insert into public.notifications (recipient_id, audience, kind, event_key, title, body, store_id, data)
  values (new.owner_id, 'customer', 'sakada_application',
          'sakada_status:' || new.id::text || ':' || new.sakada_status::text || ':'
            || coalesce(extract(epoch from new.reviewed_at)::bigint::text, '0'),
          v_title, v_body, new.id,
          jsonb_build_object('store_name', new.store_name, 'sakada_status', new.sakada_status))
  on conflict (event_key) do nothing;

  return new;
end $$;

drop trigger if exists notify_sakada_status_trg on public.stores;
create trigger notify_sakada_status_trg
  after update on public.stores
  for each row execute function public.notify_sakada_status();

-- Fire a device push whenever an in-app notification row is created.
create or replace function public.dispatch_push_notification()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_url text;
  v_secret text;
begin
  select value into v_url from public.app_config where key = 'push_dispatch_url';
  select value into v_secret from public.app_config where key = 'push_dispatch_secret';
  if v_url is null or v_secret is null then return new; end if;

  perform extensions.net.http_post(
    url := v_url,
    body := jsonb_build_object('notification_id', new.id),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-secret', v_secret
    ),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  return new;
end $$;

drop trigger if exists dispatch_push_notification_trg on public.notifications;
create trigger dispatch_push_notification_trg
  after insert on public.notifications
  for each row execute function public.dispatch_push_notification();


-- ===== from 20260908192454_4d3680bb-27c6-4e99-a4e6-cf6a362682bc.sql =====

revoke all on function public.notify_sakada_status() from anon, authenticated;
revoke all on function public.dispatch_push_notification() from anon, authenticated;


-- ===== from 20260909004841_5fad9730-2048-434d-bbda-7dbee9eb38dc.sql =====

ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'staff';


-- ===== from 20260909004955_4258fa66-77ad-45b0-9c62-c6aaf8922d16.sql =====

-- 1. helpers ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.has_role(auth.uid(), 'staff'::public.app_role)
      or public.has_role(auth.uid(), 'admin'::public.app_role)
$$;
REVOKE ALL ON FUNCTION public.is_staff() FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.my_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select case
    when public.has_role(auth.uid(), 'admin'::public.app_role) then 'admin'
    when public.has_role(auth.uid(), 'staff'::public.app_role) then 'staff'
    else 'customer' end
$$;

-- 2. audit trail ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.role_change_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_user_id uuid NOT NULL,
  target_email text,
  previous_role text NOT NULL,
  new_role text NOT NULL,
  changed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.role_change_log TO authenticated;
GRANT ALL ON public.role_change_log TO service_role;
ALTER TABLE public.role_change_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS role_change_log_admin_read ON public.role_change_log;
drop policy if exists role_change_log_admin_read on public.role_change_log;
create policy role_change_log_admin_read on public.role_change_log
  FOR SELECT TO authenticated USING (public.is_admin());

-- 3. RLS for staff ----------------------------------------------------------
DROP POLICY IF EXISTS products_staff_read ON public.products;
drop policy if exists products_staff_read on public.products;
create policy products_staff_read on public.products FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS products_staff_insert ON public.products;
drop policy if exists products_staff_insert on public.products;
create policy products_staff_insert on public.products FOR INSERT TO authenticated WITH CHECK (public.is_staff());
DROP POLICY IF EXISTS products_staff_update ON public.products;
drop policy if exists products_staff_update on public.products;
create policy products_staff_update on public.products FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS categories_staff_read ON public.categories;
drop policy if exists categories_staff_read on public.categories;
create policy categories_staff_read on public.categories FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS orders_staff_read ON public.orders;
drop policy if exists orders_staff_read on public.orders;
create policy orders_staff_read on public.orders FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS order_items_staff_read ON public.order_items;
drop policy if exists order_items_staff_read on public.order_items;
create policy order_items_staff_read on public.order_items FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS order_history_staff_read ON public.order_status_history;
drop policy if exists order_history_staff_read on public.order_status_history;
create policy order_history_staff_read on public.order_status_history FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS stores_staff_read ON public.stores;
drop policy if exists stores_staff_read on public.stores;
create policy stores_staff_read on public.stores FOR SELECT TO authenticated USING (public.is_staff());

-- 4. operational RPCs accept staff -----------------------------------------
CREATE OR REPLACE FUNCTION public.admin_change_order_status(p_order_id uuid, p_next order_status, p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
declare
  v_current public.order_status;
  v_target public.order_status;
  v_allowed boolean := false;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN'; end if;
  select status into v_current from public.orders where id = p_order_id for update;
  if v_current is null then raise exception 'NOT_FOUND'; end if;
  if p_next = 'cancelled' then raise exception 'USE_CANCEL_FUNCTION'; end if;
  v_target := p_next;
  if v_current = 'pending' and p_next = 'confirmed' then v_target := 'preparing'; end if;
  v_allowed := (v_current = 'pending'   and v_target = 'preparing')
            or (v_current = 'confirmed' and v_target = 'preparing')
            or (v_current = 'confirmed' and v_target = 'ready')
            or (v_current = 'preparing' and v_target = 'ready')
            or (v_current = 'ready'     and v_target = 'completed');
  if not v_allowed then raise exception 'INVALID_TRANSITION'; end if;
  update public.orders set status = v_target where id = p_order_id and status = v_current;
  if not found then raise exception 'INVALID_TRANSITION'; end if;
  insert into public.order_status_history (order_id, status, note, changed_by)
  values (p_order_id, v_target, nullif(trim(coalesce(p_note,'')), ''), auth.uid());
  return jsonb_build_object('status', v_target);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_list_products()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $function$
begin
  if not public.is_staff() then raise exception 'FORBIDDEN'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'slug', p.slug, 'category_id', p.category_id,
    'price_cents', p.price_cents, 'sakada_price_cents', p.sakada_price_cents,
    'image_url', p.image_url, 'is_active', p.is_active,
    'product_code', p.product_code, 'barcode', p.barcode,
    'stock_qty', p.stock_qty, 'unit', p.unit, 'description', p.description,
    'updated_at', p.updated_at
  ) order by p.name) from public.products p), '[]'::jsonb);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_list_stores()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $function$
begin
  if not public.is_staff() then raise exception 'FORBIDDEN'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(s) || jsonb_build_object(
      'owner_name', pr.full_name,
      'owner_email', coalesce(pr.email, u.email),
      'owner_mobile', pr.mobile
    ) order by s.applied_at desc)
    from public.stores s
    left join public.profiles pr on pr.id = s.owner_id
    left join auth.users u on u.id = s.owner_id
  ), '[]'::jsonb);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_review_store(p_store_id uuid, p_status sakada_status, p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
declare v jsonb;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN'; end if;
  update public.stores set sakada_status = p_status, reviewed_at = now(), reviewed_by = auth.uid(),
    review_note = nullif(trim(coalesce(p_note,'')),'')
  where id = p_store_id returning to_jsonb(stores.*) into v;
  if v is null then raise exception 'NOT_FOUND'; end if;
  return v;
end; $function$;

-- 5. staff get operational notifications ------------------------------------
CREATE OR REPLACE FUNCTION public.notify_order_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
declare
  o public.orders%rowtype; v_items int; v_mode text; v_store text;
  v_body text; v_title text; v_short text;
begin
  select * into o from public.orders where id = new.order_id;
  if o.id is null then return new; end if;
  v_short := '#' || lpad(o.display_no::text, 4, '0');

  if new.status = 'pending' then
    select count(*)::int into v_items from public.order_items i where i.order_id = o.id;
    v_mode := case when o.pricing_mode = 'sakada' then 'SAKADA' else 'REGULAR' end;
    v_store := coalesce(o.store_name_snapshot, '—');
    insert into public.notifications (recipient_id, audience, kind, event_key, title, body,
                                      order_id, order_number, data)
    select r.user_id, 'admin', 'new_order',
           'order_new:' || o.id::text || ':' || r.user_id::text,
           'NEW ORDER RECEIVED',
           v_short || ' · ' || o.customer_name || ' · ' || v_mode || ' · '
             || v_items::text || ' item' || case when v_items = 1 then '' else 's' end
             || ' · PHP ' || to_char(o.total_cents / 100.0, 'FM999999990.00'),
           o.id, o.order_number,
           jsonb_build_object('store_name', v_store, 'customer_name', o.customer_name,
                              'pricing_mode', lower(v_mode), 'item_count', v_items,
                              'total_cents', o.total_cents, 'display_no', o.display_no)
    from (select distinct user_id from public.user_roles where role in ('admin','staff')) r
    on conflict (event_key) do nothing;
    return new;
  end if;

  if o.customer_id is null then return new; end if;
  v_title := case new.status
    when 'confirmed' then 'Order accepted'
    when 'preparing' then 'Order being prepared'
    when 'ready'     then 'Order ready for pickup'
    when 'completed' then 'Order completed'
    when 'cancelled' then 'Order cancelled' else null end;
  v_body := case new.status
    when 'confirmed' then 'Your order has been accepted.'
    when 'preparing' then 'Your order is now being prepared.'
    when 'ready'     then 'Your order is ready for pickup.'
    when 'completed' then 'Your order has been completed. Thank you for ordering from De Silva Mini Mart!'
    when 'cancelled' then 'Your order has been cancelled.' else null end;
  if v_title is null then return new; end if;
  insert into public.notifications (recipient_id, audience, kind, event_key, title, body,
                                    order_id, order_number, data)
  values (o.customer_id, 'customer', 'order_status',
          'order_status:' || new.id::text, v_title, v_body,
          o.id, o.order_number, jsonb_build_object('status', new.status, 'display_no', o.display_no))
  on conflict (event_key) do nothing;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.notify_sakada_application()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
begin
  if tg_op = 'UPDATE' and not (new.sakada_status = 'pending' and old.sakada_status is distinct from 'pending') then
    return new;
  end if;
  insert into public.notifications (recipient_id, audience, kind, event_key, title, body, store_id, data)
  select r.user_id, 'admin', 'sakada_application',
         'sakada:' || new.id::text || ':' || extract(epoch from new.applied_at)::bigint::text || ':' || r.user_id::text,
         'NEW SAKADA APPLICATION',
         new.store_name || ' · ' || coalesce(new.business_type, 'Business type not set')
           || ' · ' || coalesce(new.contact_number, 'No contact number'),
         new.id,
         jsonb_build_object('store_name', new.store_name, 'store_address', new.store_address,
                            'contact_number', new.contact_number, 'business_type', new.business_type,
                            'notes', new.notes)
  from (select distinct user_id from public.user_roles where role in ('admin','staff')) r
  on conflict (event_key) do nothing;
  return new;
end $function$;

-- 6. access management ------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_accounts(p_search text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $function$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'role_rank', lower(x->>'label'))
    from (
      select jsonb_build_object(
        'user_id', u.id,
        'email', coalesce(pr.email, u.email),
        'full_name', pr.full_name,
        'mobile', pr.mobile,
        'label', coalesce(nullif(pr.full_name,''), coalesce(pr.email, u.email), 'Account'),
        'role', case when exists (select 1 from public.user_roles r where r.user_id = u.id and r.role = 'admin') then 'admin'
                     when exists (select 1 from public.user_roles r where r.user_id = u.id and r.role = 'staff') then 'staff'
                     else 'customer' end,
        'role_rank', case when exists (select 1 from public.user_roles r where r.user_id = u.id and r.role = 'admin') then '1'
                          when exists (select 1 from public.user_roles r where r.user_id = u.id and r.role = 'staff') then '2'
                          else '3' end,
        'is_self', u.id = auth.uid(),
        'created_at', u.created_at
      ) as x
      from auth.users u
      left join public.profiles pr on pr.id = u.id
      where p_search is null or trim(p_search) = ''
         or lower(coalesce(pr.full_name,'')) like '%' || lower(trim(p_search)) || '%'
         or lower(coalesce(pr.email, u.email, '')) like '%' || lower(trim(p_search)) || '%'
         or coalesce(pr.mobile,'') like '%' || trim(p_search) || '%'
      limit 500
    ) s
  ), '[]'::jsonb);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_set_user_role(p_user_id uuid, p_role text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
declare v_prev text; v_email text; v_admins int;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_role not in ('customer','staff','admin') then raise exception 'INVALID_ROLE'; end if;
  if p_user_id = auth.uid() then raise exception 'CANNOT_MODIFY_SELF'; end if;

  select coalesce(pr.email, u.email) into v_email
  from auth.users u left join public.profiles pr on pr.id = u.id where u.id = p_user_id;
  if v_email is null and not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'NOT_FOUND';
  end if;

  v_prev := case when exists (select 1 from public.user_roles r where r.user_id = p_user_id and r.role = 'admin') then 'admin'
                 when exists (select 1 from public.user_roles r where r.user_id = p_user_id and r.role = 'staff') then 'staff'
                 else 'customer' end;

  if v_prev = 'admin' and p_role <> 'admin' then
    select count(distinct user_id)::int into v_admins from public.user_roles where role = 'admin';
    if v_admins <= 1 then raise exception 'LAST_ADMIN'; end if;
  end if;

  if p_role = 'admin' then
    delete from public.user_roles where user_id = p_user_id and role = 'staff';
    insert into public.user_roles (user_id, role) values (p_user_id, 'admin')
      on conflict (user_id, role) do nothing;
    if v_email is not null then
      insert into public.admin_allowlist (email, is_active, invited_by)
      values (lower(v_email), true, auth.uid())
      on conflict do nothing;
      update public.admin_allowlist set is_active = true, updated_at = now()
        where lower(email) = lower(v_email);
    end if;
  elsif p_role = 'staff' then
    delete from public.user_roles where user_id = p_user_id and role = 'admin';
    if v_email is not null then
      update public.admin_allowlist set is_active = false, updated_at = now()
        where lower(email) = lower(v_email);
    end if;
    insert into public.user_roles (user_id, role) values (p_user_id, 'staff')
      on conflict (user_id, role) do nothing;
  else
    delete from public.user_roles where user_id = p_user_id and role in ('admin','staff');
    if v_email is not null then
      update public.admin_allowlist set is_active = false, updated_at = now()
        where lower(email) = lower(v_email);
    end if;
  end if;

  insert into public.role_change_log (target_user_id, target_email, previous_role, new_role, changed_by)
  values (p_user_id, v_email, v_prev, p_role, auth.uid());

  return jsonb_build_object('user_id', p_user_id, 'role', p_role, 'previous_role', v_prev);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_role_changes()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $function$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', l.id, 'target_email', l.target_email, 'previous_role', l.previous_role,
      'new_role', l.new_role, 'created_at', l.created_at,
      'changed_by_email', coalesce(pr.email, cu.email)
    ) order by l.created_at desc)
    from (select * from public.role_change_log order by created_at desc limit 50) l
    left join auth.users cu on cu.id = l.changed_by
    left join public.profiles pr on pr.id = l.changed_by
  ), '[]'::jsonb);
end; $function$;

REVOKE ALL ON FUNCTION public.admin_list_accounts(text) FROM anon;
REVOKE ALL ON FUNCTION public.admin_set_user_role(uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public.admin_role_changes() FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_list_accounts(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_role_changes() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_role() TO authenticated;


-- ===== from 20260909005012_cc09888f-52cd-4d81-a8e7-c1824a5c16bb.sql =====

REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.my_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_accounts(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_user_role(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_role_changes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_accounts(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_role_changes() TO authenticated;


-- ===== from 20260909213028_0fbefab2-0902-4f39-b4d6-219c807b0bab.sql =====

GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_sakada() TO authenticated;


-- ===== from 20260909214230_21ad1873-8ed2-4b59-9c78-961dcafbfb3b.sql =====

create or replace function public.dispatch_push_notification()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'net'
as $function$
declare
  v_url text;
  v_secret text;
begin
  select value into v_url from public.app_config where key = 'push_dispatch_url';
  select value into v_secret from public.app_config where key = 'push_dispatch_secret';
  if v_url is null or v_secret is null then
    insert into public.app_config(key, value) values ('push_dispatch_last_error', 'dispatch url or secret missing')
      on conflict (key) do update set value = excluded.value;
    return new;
  end if;

  -- pg_net lives in schema net; a qualified extensions.net.* call is parsed as a
  -- cross-database reference and always fails, which silently killed every push.
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('notification_id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  insert into public.app_config(key, value)
  values ('push_dispatch_last_error', left(sqlerrm, 300) || ' @ ' || now()::text)
  on conflict (key) do update set value = excluded.value;
  raise warning 'push dispatch failed: %', sqlerrm;
  return new;
end $function$;


-- ===== from 20260909231554_aff937d2-3760-4b42-87b2-e500f061e003.sql =====


CREATE TABLE IF NOT EXISTS public.admin_deletion_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  actor_email text,
  target_type text NOT NULL,
  target_id uuid,
  target_label text,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.admin_deletion_log TO authenticated;
GRANT ALL ON public.admin_deletion_log TO service_role;

ALTER TABLE public.admin_deletion_log ENABLE ROW LEVEL SECURITY;

drop policy if exists admin_deletion_log_admin_read on public.admin_deletion_log;

create policy admin_deletion_log_admin_read on public.admin_deletion_log
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.admin_delete_store(p_store_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare v_store public.stores%rowtype; v_actor_email text;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;

  select * into v_store from public.stores where id = p_store_id;
  if v_store.id is null then raise exception 'NOT_FOUND'; end if;

  update public.orders set store_id = null where store_id = p_store_id;
  update public.notifications set store_id = null where store_id = p_store_id;
  delete from public.stores where id = p_store_id;

  select coalesce(pr.email, u.email) into v_actor_email
  from auth.users u left join public.profiles pr on pr.id = u.id where u.id = auth.uid();

  insert into public.admin_deletion_log (actor_id, actor_email, target_type, target_id, target_label, action, details)
  values (auth.uid(), v_actor_email, 'store', p_store_id, v_store.store_name, 'delete_store',
          jsonb_build_object('owner_id', v_store.owner_id, 'previous_status', v_store.sakada_status));

  return jsonb_build_object('ok', true, 'store_name', v_store.store_name);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_purge_customer_records(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare v_email text; v_label text; v_actor_email text; v_store record;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_user_id = auth.uid() then raise exception 'CANNOT_MODIFY_SELF'; end if;
  if exists (select 1 from public.user_roles r where r.user_id = p_user_id) then
    raise exception 'NOT_A_CUSTOMER';
  end if;

  select coalesce(pr.email, u.email), coalesce(nullif(pr.full_name,''), coalesce(pr.email, u.email), 'Account')
  into v_email, v_label
  from auth.users u left join public.profiles pr on pr.id = u.id where u.id = p_user_id;

  if not exists (select 1 from auth.users where id = p_user_id) then raise exception 'NOT_FOUND'; end if;

  for v_store in select id from public.stores where owner_id = p_user_id loop
    update public.orders set store_id = null where store_id = v_store.id;
    update public.notifications set store_id = null where store_id = v_store.id;
    delete from public.stores where id = v_store.id;
  end loop;

  update public.orders set customer_id = null where customer_id = p_user_id;

  delete from public.push_deliveries d
    using public.push_subscriptions s
    where d.subscription_id = s.id and s.user_id = p_user_id;
  delete from public.push_subscriptions where user_id = p_user_id;
  delete from public.notifications where recipient_id = p_user_id;
  delete from public.profiles where id = p_user_id;
  if v_email is not null then
    delete from public.admin_allowlist where lower(email) = lower(v_email);
  end if;

  select coalesce(pr.email, u.email) into v_actor_email
  from auth.users u left join public.profiles pr on pr.id = u.id where u.id = auth.uid();

  insert into public.admin_deletion_log (actor_id, actor_email, target_type, target_id, target_label, action, details)
  values (auth.uid(), v_actor_email, 'customer', p_user_id, v_label, 'delete_customer',
          jsonb_build_object('email', v_email));

  return jsonb_build_object('ok', true, 'email', v_email, 'label', v_label);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_deletion_history()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(l) order by l.created_at desc)
    from (select * from public.admin_deletion_log order by created_at desc limit 50) l
  ), '[]'::jsonb);
end; $function$;

REVOKE ALL ON FUNCTION public.admin_delete_store(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.admin_purge_customer_records(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.admin_deletion_history() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_store(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_purge_customer_records(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_deletion_history() TO authenticated, service_role;


-- ===== from 20260911022527_7579fdba-4d38-402c-962d-f0a2a209af1a.sql =====

create table if not exists public.native_push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  platform text NOT NULL DEFAULT 'android',
  device_label text,
  is_active boolean NOT NULL DEFAULT true,
  last_success_at timestamptz,
  failure_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.native_push_tokens TO authenticated;
GRANT ALL ON public.native_push_tokens TO service_role;

ALTER TABLE public.native_push_tokens ENABLE ROW LEVEL SECURITY;

drop policy if exists native_push_select_own on public.native_push_tokens;

create policy native_push_select_own on public.native_push_tokens
  FOR SELECT TO authenticated USING (user_id = auth.uid());
drop policy if exists native_push_insert_own on public.native_push_tokens;
create policy native_push_insert_own on public.native_push_tokens
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
drop policy if exists native_push_update_own on public.native_push_tokens;
create policy native_push_update_own on public.native_push_tokens
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
drop policy if exists native_push_delete_own on public.native_push_tokens;
create policy native_push_delete_own on public.native_push_tokens
  FOR DELETE TO authenticated USING (user_id = auth.uid());

create index if not exists native_push_tokens_user_idx ON public.native_push_tokens (user_id) WHERE is_active;

drop trigger if exists native_push_tokens_updated_at on public.native_push_tokens;
CREATE TRIGGER native_push_tokens_updated_at
  BEFORE UPDATE ON public.native_push_tokens
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.push_deliveries ALTER COLUMN subscription_id DROP NOT NULL;
ALTER TABLE public.push_deliveries ADD COLUMN if not exists native_token_id uuid REFERENCES public.native_push_tokens(id) ON DELETE CASCADE;
create UNIQUE index if not exists push_deliveries_native_unique ON public.push_deliveries (notification_id, native_token_id) WHERE native_token_id IS NOT NULL;


-- ===== end of consolidated schema =====
-- Reminder: set app_config.push_dispatch_url to the deployed
-- https://<domain>/api/public/push/dispatch if web/native push is wanted,
-- together with VAPID_* / FIREBASE_SERVICE_ACCOUNT_JSON env vars in Vercel.
