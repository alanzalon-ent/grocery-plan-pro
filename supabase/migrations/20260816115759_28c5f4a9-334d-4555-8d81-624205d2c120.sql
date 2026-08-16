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
create policy stores_owner_read on public.stores for select to authenticated using (owner_id = auth.uid());
drop policy if exists stores_admin_read on public.stores;
create policy stores_admin_read on public.stores for select to authenticated using (public.is_admin());
drop policy if exists stores_owner_insert on public.stores;
create policy stores_owner_insert on public.stores for insert to authenticated
  with check (owner_id = auth.uid() and sakada_status = 'pending');
drop policy if exists stores_owner_update on public.stores;
create policy stores_owner_update on public.stores for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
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
create trigger stores_protect_admin_fields_trg before update on public.stores
  for each row execute function public.stores_protect_admin_fields();

drop trigger if exists update_stores_updated_at on public.stores;
create trigger update_stores_updated_at before update on public.stores
  for each row execute function public.update_updated_at_column();

-- 3. products / orders columns
alter table public.products add column if not exists sakada_price_cents bigint;
alter table public.products drop constraint if exists products_sakada_price_nonneg;
alter table public.products add constraint products_sakada_price_nonneg check (sakada_price_cents is null or sakada_price_cents >= 0);

alter table public.orders add column if not exists store_id uuid references public.stores(id);
alter table public.orders add column if not exists store_name_snapshot text;
alter table public.orders add column if not exists pricing_mode text not null default 'regular';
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