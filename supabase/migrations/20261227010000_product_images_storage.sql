-- ============================================================================
-- De Silva Mini Mart — product image uploads (Supabase Storage)
--
-- Run once in Supabase Dashboard -> SQL Editor -> New query -> Run
-- (after 20261227000000_de_silva_schema.sql). Idempotent: safe to re-run.
--
-- Creates a PUBLIC bucket `product-images` so shop/cart/product pages can
-- show images via plain public URLs (stored in products.image_url, unchanged).
-- Anyone can read; only admin/staff (public.is_staff(), which includes
-- admin) can upload, replace, or delete files.
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = true;

-- Public read
drop policy if exists "product_images_public_read" on storage.objects;
create policy "product_images_public_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-images');

-- Admin/staff upload
drop policy if exists "product_images_staff_insert" on storage.objects;
create policy "product_images_staff_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'product-images' and public.is_staff());

-- Admin/staff replace
drop policy if exists "product_images_staff_update" on storage.objects;
create policy "product_images_staff_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'product-images' and public.is_staff())
  with check (bucket_id = 'product-images' and public.is_staff());

-- Admin/staff delete
drop policy if exists "product_images_staff_delete" on storage.objects;
create policy "product_images_staff_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'product-images' and public.is_staff());
