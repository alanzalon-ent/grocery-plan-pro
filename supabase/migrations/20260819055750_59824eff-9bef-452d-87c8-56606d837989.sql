ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS product_code text,
  ADD COLUMN IF NOT EXISTS barcode text,
  ADD COLUMN IF NOT EXISTS stock_qty integer,
  ADD COLUMN IF NOT EXISTS unit text,
  ADD COLUMN IF NOT EXISTS description text;

UPDATE public.products
SET product_code = 'P-' || upper(substr(replace(id::text,'-',''), 1, 8))
WHERE product_code IS NULL OR btrim(product_code) = '';

CREATE UNIQUE INDEX IF NOT EXISTS products_product_code_key
  ON public.products (lower(btrim(product_code)))
  WHERE product_code IS NOT NULL;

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
    'stock_qty', p.stock_qty, 'unit', p.unit, 'description', p.description
  ) order by p.name) from public.products p), '[]'::jsonb);
end; $function$;