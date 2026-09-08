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