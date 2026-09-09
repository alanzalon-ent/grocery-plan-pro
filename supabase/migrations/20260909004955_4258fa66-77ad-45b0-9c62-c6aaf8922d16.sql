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
CREATE POLICY role_change_log_admin_read ON public.role_change_log
  FOR SELECT TO authenticated USING (public.is_admin());

-- 3. RLS for staff ----------------------------------------------------------
DROP POLICY IF EXISTS products_staff_read ON public.products;
CREATE POLICY products_staff_read ON public.products FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS products_staff_insert ON public.products;
CREATE POLICY products_staff_insert ON public.products FOR INSERT TO authenticated WITH CHECK (public.is_staff());
DROP POLICY IF EXISTS products_staff_update ON public.products;
CREATE POLICY products_staff_update ON public.products FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS categories_staff_read ON public.categories;
CREATE POLICY categories_staff_read ON public.categories FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS orders_staff_read ON public.orders;
CREATE POLICY orders_staff_read ON public.orders FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS order_items_staff_read ON public.order_items;
CREATE POLICY order_items_staff_read ON public.order_items FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS order_history_staff_read ON public.order_status_history;
CREATE POLICY order_history_staff_read ON public.order_status_history FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS stores_staff_read ON public.stores;
CREATE POLICY stores_staff_read ON public.stores FOR SELECT TO authenticated USING (public.is_staff());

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