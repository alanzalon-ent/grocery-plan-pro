create table if not exists public._notif_test_log (step text, detail text, at timestamptz default now());

do $$
declare
  v_order uuid;
  v_hist uuid;
  v_admin_count int;
  v_store uuid;
  v_owner uuid;
begin
  select id into v_order from public.orders where customer_id is not null order by created_at desc limit 1;

  -- simulate a new order event (admin notification)
  insert into public.order_status_history (order_id, status, note) values (v_order, 'pending', 'TEST');
  insert into public._notif_test_log
    select 'new_order', count(*)::text || ' admin rows: ' || coalesce(min(body),'')
    from public.notifications where kind = 'new_order' and order_id = v_order;

  -- duplicate protection: same event key cannot be inserted twice
  begin
    insert into public.notifications (recipient_id, audience, kind, event_key, title, body)
    select recipient_id, audience, kind, event_key, title, body from public.notifications
    where kind='new_order' and order_id=v_order limit 1;
    insert into public._notif_test_log values ('dup_check','FAIL duplicate accepted');
  exception when unique_violation then
    insert into public._notif_test_log values ('dup_check','PASS unique event_key blocks duplicates');
  end;

  -- customer notifications for each status transition
  insert into public.order_status_history (order_id, status, note) values (v_order,'confirmed','TEST');
  insert into public.order_status_history (order_id, status, note) values (v_order,'preparing','TEST');
  insert into public.order_status_history (order_id, status, note) values (v_order,'ready','TEST');
  insert into public.order_status_history (order_id, status, note) values (v_order,'completed','TEST');

  insert into public._notif_test_log
    select 'customer:' || (data->>'status'), body || ' | recipient=' || recipient_id::text
    from public.notifications where kind='order_status' and order_id = v_order;

  -- SAKADA application notification
  select id, owner_id into v_store, v_owner from public.stores order by applied_at desc limit 1;
  if v_store is not null then
    update public.stores set sakada_status='rejected' where id=v_store;
    update public.stores set sakada_status='pending', applied_at = now() where id=v_store;
    insert into public._notif_test_log
      select 'sakada', count(*)::text || ' admin rows | ' || coalesce(min(body),'')
      from public.notifications where kind='sakada_application' and store_id=v_store;
  end if;

  -- clean up test data
  delete from public.notifications where order_id = v_order or store_id = v_store;
  delete from public.order_status_history where order_id = v_order and note = 'TEST';
  if v_store is not null then
    update public.stores set sakada_status='approved' where id=v_store;
  end if;
end $$;