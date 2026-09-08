CREATE OR REPLACE FUNCTION public.price_products(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sakada boolean := public.has_sakada();
  v_rows jsonb;
begin
  if p_ids is null or array_length(p_ids, 1) is null then return '[]'::jsonb; end if;
  if array_length(p_ids, 1) > 200 then raise exception 'TOO_MANY_ITEMS'; end if;

  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v_rows
  from (
    select p.id, p.name, p.slug, p.category_id, p.image_url, p.unit, p.stock_qty, p.is_active,
           p.price_cents as regular_price_cents,
           case when v_sakada then coalesce(p.sakada_price_cents, p.price_cents) else p.price_cents end as effective_price_cents,
           (v_sakada and p.sakada_price_cents is not null and p.sakada_price_cents < p.price_cents) as is_sakada_price
    from public.products p
    where p.id = any(p_ids)
  ) t;

  return v_rows;
end; $function$;

REVOKE ALL ON FUNCTION public.price_products(uuid[]) FROM public;
GRANT EXECUTE ON FUNCTION public.price_products(uuid[]) TO anon, authenticated, service_role;
