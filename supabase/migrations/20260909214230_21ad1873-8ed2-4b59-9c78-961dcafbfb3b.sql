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