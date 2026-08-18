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
