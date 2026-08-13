-- 1. profiles: mobile + updated_at + insert/own policies
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS mobile text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (id = auth.uid());

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

-- 2. orders: customer_id
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS orders_customer_id_idx ON public.orders (customer_id);

DROP POLICY IF EXISTS orders_customer_read ON public.orders;
CREATE POLICY orders_customer_read ON public.orders
  FOR SELECT TO authenticated USING (customer_id = auth.uid());

DROP POLICY IF EXISTS order_items_customer_read ON public.order_items;
CREATE POLICY order_items_customer_read ON public.order_items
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
CREATE POLICY admin_allowlist_admin_read ON public.admin_allowlist
  FOR SELECT TO authenticated USING (public.is_admin());

DROP TRIGGER IF EXISTS update_admin_allowlist_updated_at ON public.admin_allowlist;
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