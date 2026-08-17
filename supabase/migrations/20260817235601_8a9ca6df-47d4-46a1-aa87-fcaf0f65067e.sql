-- 1. Hide sakada_price_cents from the Data API (column-level SELECT grants)
REVOKE SELECT ON public.products FROM anon, authenticated;
GRANT SELECT (id, name, slug, category_id, price_cents, image_url, is_active, created_at, updated_at)
  ON public.products TO anon, authenticated;
GRANT ALL ON public.products TO service_role;

-- 2. get_catalog also returns the regular price so approved stores can see the strike-through
CREATE OR REPLACE FUNCTION public.get_catalog(p_slug text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'slug', p.slug,
    'category_id', p.category_id,
    'image_url', p.image_url,
    'regular_price_cents', p.price_cents,
    'effective_price_cents', case when public.has_sakada()
      then coalesce(p.sakada_price_cents, p.price_cents) else p.price_cents end,
    'is_sakada_price', public.has_sakada() and p.sakada_price_cents is not null
      and p.sakada_price_cents < p.price_cents
  ) order by p.name), '[]'::jsonb)
  from public.products p
  where p.is_active = true and (p_slug is null or p.slug = p_slug)
$function$;

-- 3. admin_list_stores includes owner contact info for review
CREATE OR REPLACE FUNCTION public.admin_list_stores()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(s) || jsonb_build_object(
      'owner_name', pr.full_name,
      'owner_email', coalesce(pr.email, u.email),
      'owner_mobile', pr.mobile
    ) order by s.applied_at desc)
    from public.stores s
    left join public.profiles pr on pr.id = s.owner_id
    left join auth.users u on u.id = s.owner_id
  ), '[]'::jsonb);
end; $function$;