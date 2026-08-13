
create type public.app_role as enum ('admin');
create type public.order_status as enum ('pending','confirmed','preparing','ready','completed','cancelled');
create type public.adjustment_reason as enum ('order','cancel','manual','import');

-- profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  created_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "profiles_select_own" on public.profiles for select to authenticated using (id = auth.uid());
create policy "profiles_update_own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- user_roles (no client writes at all)
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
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
create table public.categories (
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
create policy "categories_public_read" on public.categories for select to anon, authenticated using (is_active = true);
create policy "categories_admin_read" on public.categories for select to authenticated using (public.is_admin());
create policy "categories_admin_write" on public.categories for insert to authenticated with check (public.is_admin());
create policy "categories_admin_update" on public.categories for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "categories_admin_delete" on public.categories for delete to authenticated using (public.is_admin());

-- products
create table public.products (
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
create policy "products_public_read" on public.products for select to anon, authenticated using (is_active = true);
create policy "products_admin_read" on public.products for select to authenticated using (public.is_admin());
create policy "products_admin_write" on public.products for insert to authenticated with check (public.is_admin());
create policy "products_admin_update" on public.products for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "products_admin_delete" on public.products for delete to authenticated using (public.is_admin());

create index products_category_active_idx on public.products (category_id, is_active);
create index products_name_trgm_idx on public.products using gin (to_tsvector('simple', name));

-- order counters
create table public.order_counters (
  order_date date primary key,
  last_seq int not null default 0
);
grant all on public.order_counters to service_role;
alter table public.order_counters enable row level security;

-- orders
create table public.orders (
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
create policy "orders_admin_read" on public.orders for select to authenticated using (public.is_admin());
create policy "orders_admin_update" on public.orders for update to authenticated using (public.is_admin()) with check (public.is_admin());
create index orders_status_created_idx on public.orders (status, created_at desc);
create index orders_mobile_idx on public.orders (mobile);

create table public.order_items (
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
create policy "order_items_admin_read" on public.order_items for select to authenticated using (public.is_admin());
create index order_items_order_idx on public.order_items (order_id);

create table public.order_status_history (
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
create policy "order_history_admin_read" on public.order_status_history for select to authenticated using (public.is_admin());
create index order_history_order_idx on public.order_status_history (order_id, created_at);

create table public.inventory_adjustments (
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
create policy "adjustments_admin_read" on public.inventory_adjustments for select to authenticated using (public.is_admin());
create index adjustments_product_idx on public.inventory_adjustments (product_id, created_at desc);
create index adjustments_order_reason_idx on public.inventory_adjustments (order_id, reason);

-- store settings
create table public.store_settings (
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
create policy "settings_admin_read" on public.store_settings for select to authenticated using (public.is_admin());
create policy "settings_admin_update" on public.store_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

insert into public.store_settings (id, description, phone, email, pickup_instructions)
values (true, 'Your daily essentials, always here.', '', '', 'Please wait for our confirmation before heading to the store. Bring your order number when you pick up.');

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
