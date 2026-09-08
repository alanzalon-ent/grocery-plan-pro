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
ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
ALTER PUBLICATION supabase_realtime ADD TABLE public.order_status_history;
