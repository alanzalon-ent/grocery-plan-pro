REVOKE EXECUTE ON FUNCTION public.admin_list_products() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_products() TO authenticated;