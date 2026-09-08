
create extension if not exists pg_net with schema extensions;

create table public.push_subscriptions (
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
create index push_subscriptions_user_idx on public.push_subscriptions(user_id);

grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;
alter table public.push_subscriptions enable row level security;

create policy push_subs_select_own on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());
create policy push_subs_insert_own on public.push_subscriptions
  for insert to authenticated with check (user_id = auth.uid());
create policy push_subs_update_own on public.push_subscriptions
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_subs_delete_own on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());

create trigger push_subscriptions_updated_at before update on public.push_subscriptions
  for each row execute function public.update_updated_at_column();

create table public.push_deliveries (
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
create policy push_deliveries_no_client on public.push_deliveries
  for select to authenticated using (false);

create table public.app_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
grant all on public.app_config to service_role;
alter table public.app_config enable row level security;
create policy app_config_no_client on public.app_config
  for select to authenticated using (false);

insert into public.app_config (key, value) values
  ('push_dispatch_url', 'https://project--62b43d6d-b850-4379-8791-98fc438493a4.lovable.app/api/public/push/dispatch'),
  ('push_dispatch_secret', encode(gen_random_bytes(32), 'hex'))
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

create trigger dispatch_push_notification_trg
  after insert on public.notifications
  for each row execute function public.dispatch_push_notification();
