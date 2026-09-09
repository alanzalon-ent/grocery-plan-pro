
CREATE TABLE IF NOT EXISTS public.admin_deletion_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  actor_email text,
  target_type text NOT NULL,
  target_id uuid,
  target_label text,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.admin_deletion_log TO authenticated;
GRANT ALL ON public.admin_deletion_log TO service_role;

ALTER TABLE public.admin_deletion_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY admin_deletion_log_admin_read ON public.admin_deletion_log
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.admin_delete_store(p_store_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare v_store public.stores%rowtype; v_actor_email text;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;

  select * into v_store from public.stores where id = p_store_id;
  if v_store.id is null then raise exception 'NOT_FOUND'; end if;

  update public.orders set store_id = null where store_id = p_store_id;
  update public.notifications set store_id = null where store_id = p_store_id;
  delete from public.stores where id = p_store_id;

  select coalesce(pr.email, u.email) into v_actor_email
  from auth.users u left join public.profiles pr on pr.id = u.id where u.id = auth.uid();

  insert into public.admin_deletion_log (actor_id, actor_email, target_type, target_id, target_label, action, details)
  values (auth.uid(), v_actor_email, 'store', p_store_id, v_store.store_name, 'delete_store',
          jsonb_build_object('owner_id', v_store.owner_id, 'previous_status', v_store.sakada_status));

  return jsonb_build_object('ok', true, 'store_name', v_store.store_name);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_purge_customer_records(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare v_email text; v_label text; v_actor_email text; v_store record;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_user_id = auth.uid() then raise exception 'CANNOT_MODIFY_SELF'; end if;
  if exists (select 1 from public.user_roles r where r.user_id = p_user_id) then
    raise exception 'NOT_A_CUSTOMER';
  end if;

  select coalesce(pr.email, u.email), coalesce(nullif(pr.full_name,''), coalesce(pr.email, u.email), 'Account')
  into v_email, v_label
  from auth.users u left join public.profiles pr on pr.id = u.id where u.id = p_user_id;

  if not exists (select 1 from auth.users where id = p_user_id) then raise exception 'NOT_FOUND'; end if;

  for v_store in select id from public.stores where owner_id = p_user_id loop
    update public.orders set store_id = null where store_id = v_store.id;
    update public.notifications set store_id = null where store_id = v_store.id;
    delete from public.stores where id = v_store.id;
  end loop;

  update public.orders set customer_id = null where customer_id = p_user_id;

  delete from public.push_deliveries d
    using public.push_subscriptions s
    where d.subscription_id = s.id and s.user_id = p_user_id;
  delete from public.push_subscriptions where user_id = p_user_id;
  delete from public.notifications where recipient_id = p_user_id;
  delete from public.profiles where id = p_user_id;
  if v_email is not null then
    delete from public.admin_allowlist where lower(email) = lower(v_email);
  end if;

  select coalesce(pr.email, u.email) into v_actor_email
  from auth.users u left join public.profiles pr on pr.id = u.id where u.id = auth.uid();

  insert into public.admin_deletion_log (actor_id, actor_email, target_type, target_id, target_label, action, details)
  values (auth.uid(), v_actor_email, 'customer', p_user_id, v_label, 'delete_customer',
          jsonb_build_object('email', v_email));

  return jsonb_build_object('ok', true, 'email', v_email, 'label', v_label);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_deletion_history()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(l) order by l.created_at desc)
    from (select * from public.admin_deletion_log order by created_at desc limit 50) l
  ), '[]'::jsonb);
end; $function$;

REVOKE ALL ON FUNCTION public.admin_delete_store(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.admin_purge_customer_records(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.admin_deletion_history() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_store(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_purge_customer_records(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_deletion_history() TO authenticated, service_role;
