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
create policy notifications_select_own on public.notifications
  for select to authenticated using (recipient_id = auth.uid());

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
create trigger notify_sakada_application_insert_trg
after insert on public.stores
for each row execute function public.notify_sakada_application();

drop trigger if exists notify_sakada_application_update_trg on public.stores;
create trigger notify_sakada_application_update_trg
after update of sakada_status on public.stores
for each row execute function public.notify_sakada_application();

revoke all on function public.notify_order_event() from public;
revoke all on function public.notify_sakada_application() from public;