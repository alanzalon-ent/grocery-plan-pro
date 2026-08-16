do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure::text as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

-- Public storefront routines (anonymous browsing allowed)
grant execute on function public.get_catalog(text) to anon, authenticated;
grant execute on function public.get_public_store_settings() to anon, authenticated;
grant execute on function public.get_order_by_token(text, text) to anon, authenticated;
grant execute on function public.lookup_order(text, text) to anon, authenticated;

-- Signed-in user routines
grant execute on function public.place_order(text, text, text, text, jsonb, text) to authenticated;
grant execute on function public.my_orders() to authenticated;
grant execute on function public.my_store() to authenticated;
grant execute on function public.apply_for_store(text, text, text, text, text) to authenticated;
grant execute on function public.claim_admin_access() to authenticated;
grant execute on function public.has_role(uuid, public.app_role) to authenticated;
grant execute on function public.is_admin() to authenticated;

-- Admin routines (each re-checks admin role internally)
grant execute on function public.admin_add_allowlisted_email(text) to authenticated;
grant execute on function public.admin_remove_allowlisted_email(uuid) to authenticated;
grant execute on function public.admin_set_allowlist_active(uuid, boolean) to authenticated;
grant execute on function public.admin_list_allowlist() to authenticated;
grant execute on function public.admin_list_products() to authenticated;
grant execute on function public.admin_list_stores() to authenticated;
grant execute on function public.admin_review_store(uuid, public.sakada_status, text) to authenticated;
grant execute on function public.admin_change_order_status(uuid, public.order_status, text) to authenticated;
grant execute on function public.admin_cancel_order(uuid, text) to authenticated;