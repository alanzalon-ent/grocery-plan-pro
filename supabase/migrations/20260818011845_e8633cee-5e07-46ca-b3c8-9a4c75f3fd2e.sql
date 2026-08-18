do $$
declare v_owner uuid; v_store uuid; v_cnt int; v_body text;
begin
  select u.id into v_owner from auth.users u
  where not exists (select 1 from public.stores s where s.owner_id = u.id) limit 1;
  if v_owner is null then
    insert into public._notif_test_log values ('sakada_insert','SKIPPED no free user');
    return;
  end if;
  insert into public.stores (owner_id, store_name, store_address, contact_number, business_type, notes)
  values (v_owner, 'TEST Sari-Sari', '123 Test St', '09171234567', 'Sari-sari store', 'test')
  returning id into v_store;
  select count(*), min(body) into v_cnt, v_body from public.notifications
    where kind='sakada_application' and store_id=v_store;
  insert into public._notif_test_log values ('sakada_insert', v_cnt::text || ' admin rows | ' || coalesce(v_body,''));
  delete from public.notifications where store_id = v_store;
  delete from public.stores where id = v_store;
end $$;