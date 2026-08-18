insert into public.admin_allowlist (email, is_active)
values ('a-de-silva-mini-mart@desilva.local', true)
on conflict do nothing;

select public.sync_admin_roles();

grant execute on function public.sync_admin_roles() to service_role;