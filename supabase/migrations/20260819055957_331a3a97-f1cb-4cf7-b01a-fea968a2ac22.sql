CREATE OR REPLACE FUNCTION public.products_set_code()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
begin
  if new.product_code is null or btrim(new.product_code) = '' then
    new.product_code := 'P-' || upper(substr(replace(new.id::text,'-',''), 1, 8));
  end if;
  return new;
end; $$;

DROP TRIGGER IF EXISTS products_set_code_trg ON public.products;
CREATE TRIGGER products_set_code_trg
BEFORE INSERT ON public.products
FOR EACH ROW EXECUTE FUNCTION public.products_set_code();