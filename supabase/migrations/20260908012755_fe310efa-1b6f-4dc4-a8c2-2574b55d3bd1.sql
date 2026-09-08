CREATE OR REPLACE FUNCTION public.admin_list_products()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'slug', p.slug, 'category_id', p.category_id,
    'price_cents', p.price_cents, 'sakada_price_cents', p.sakada_price_cents,
    'image_url', p.image_url, 'is_active', p.is_active,
    'product_code', p.product_code, 'barcode', p.barcode,
    'stock_qty', p.stock_qty, 'unit', p.unit, 'description', p.description,
    'updated_at', p.updated_at
  ) order by p.name) from public.products p), '[]'::jsonb);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_delete_products(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_deleted uuid[];
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  if p_ids is null or array_length(p_ids, 1) is null then
    return jsonb_build_object('deleted', 0, 'deleted_ids', '[]'::jsonb, 'failed_ids', '[]'::jsonb);
  end if;
  if array_length(p_ids, 1) > 500 then raise exception 'TOO_MANY'; end if;

  with d as (delete from public.products where id = any(p_ids) returning id)
  select coalesce(array_agg(id), '{}') into v_deleted from d;

  return jsonb_build_object(
    'deleted', coalesce(array_length(v_deleted, 1), 0),
    'deleted_ids', to_jsonb(v_deleted),
    'failed_ids', to_jsonb(array(select unnest(p_ids) except select unnest(v_deleted)))
  );
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_strong_duplicates()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_rows jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;

  with base as (
    select p.id, p.name, p.product_code, p.barcode, p.price_cents, p.sakada_price_cents,
           p.stock_qty, p.is_active, p.image_url, p.updated_at,
           lower(regexp_replace(btrim(p.name), '\s+', ' ', 'g')) as norm,
           nullif(btrim(coalesce(p.product_code, '')), '') as code,
           nullif(btrim(coalesce(p.barcode, '')), '') as bc
    from public.products p
  ),
  keyed as (
    select b.*, 'code:' || b.code as gkey, 'product_code' as reason
    from base b where b.code is not null
    union all
    select b.*, 'barcode:' || b.bc || '|' || b.norm as gkey, 'barcode_and_name' as reason
    from base b
    where b.bc is not null
      and b.bc not in ('4800000000000', '4810000000000')
      and b.bc !~ '^0+$'
  ),
  grouped as (
    select gkey, min(reason) as reason, count(*) as cnt
    from keyed group by gkey having count(*) > 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', g.gkey,
      'reason', g.reason,
      'count', g.cnt,
      'items', (
        select jsonb_agg(jsonb_build_object(
          'id', k.id, 'name', k.name, 'product_code', k.product_code, 'barcode', k.barcode,
          'price_cents', k.price_cents, 'sakada_price_cents', k.sakada_price_cents,
          'stock_qty', k.stock_qty, 'is_active', k.is_active,
          'has_image', (k.image_url is not null and btrim(k.image_url) <> ''),
          'updated_at', k.updated_at) order by k.updated_at desc)
        from keyed k where k.gkey = g.gkey
      )
    ) order by g.cnt desc), '[]'::jsonb)
  into v_rows
  from grouped g;

  return v_rows;
end; $function$;

REVOKE ALL ON FUNCTION public.admin_delete_products(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_strong_duplicates() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_products(uuid[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_strong_duplicates() TO authenticated, service_role;