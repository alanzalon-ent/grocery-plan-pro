
-- Internal helpers must not be callable by visitors
revoke all on function public.has_role(uuid, public.app_role) from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.next_order_number() from public, anon, authenticated;
revoke all on function public.order_public_json(uuid) from public, anon, authenticated;
revoke all on function public.admin_change_order_status(uuid, public.order_status, text) from public, anon;
revoke all on function public.admin_cancel_order(uuid, text) from public, anon;
revoke all on function public.admin_adjust_stock(uuid, int, text) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.admin_change_order_status(uuid, public.order_status, text) to authenticated;
grant execute on function public.admin_cancel_order(uuid, text) to authenticated;
grant execute on function public.admin_adjust_stock(uuid, int, text) to authenticated;

-- order_counters is internal bookkeeping: no client access at all
create policy "order_counters_no_client_access" on public.order_counters for select to authenticated using (false);

-- Categories
insert into public.categories (name, slug, sort_order) values
  ('Rice & Grains','rice-grains',1),
  ('Canned Goods','canned-goods',2),
  ('Snacks','snacks',3),
  ('Beverages','beverages',4),
  ('Condiments & Cooking','condiments-cooking',5),
  ('Household','household',6),
  ('Personal Care','personal-care',7);

insert into public.products (name, slug, sku, barcode, category_id, description, price_cents, cost_price_cents, stock_qty, unit)
select p.name, p.slug, p.sku, p.barcode, c.id, p.description, p.price_cents, p.cost_cents, p.stock, p.unit
from (values
  ('Jasmine Rice 5kg','jasmine-rice-5kg','RG-001','4801000000011','rice-grains','Fragrant long-grain jasmine rice.',32500,28000,40,'sack'),
  ('Well-Milled Rice 1kg','well-milled-rice-1kg','RG-002','4801000000028','rice-grains','Everyday well-milled white rice.',6500,5500,120,'kg'),
  ('Brown Rice 1kg','brown-rice-1kg','RG-003','4801000000035','rice-grains','Unpolished brown rice.',8900,7400,35,'kg'),
  ('White Sugar 1kg','white-sugar-1kg','RG-004','4801000000042','rice-grains','Refined white sugar.',7500,6300,60,'kg'),
  ('All-Purpose Flour 1kg','all-purpose-flour-1kg','RG-005','4801000000059','rice-grains','All-purpose baking flour.',6800,5600,28,'kg'),
  ('Corned Beef 150g','corned-beef-150g','CG-001','4801000001018','canned-goods','Tender corned beef chunks.',5500,4500,80,'can'),
  ('Sardines in Tomato Sauce 155g','sardines-tomato-155g','CG-002','4801000001025','canned-goods','Classic sardines in tomato sauce.',2500,1900,150,'can'),
  ('Luncheon Meat 340g','luncheon-meat-340g','CG-003','4801000001032','canned-goods','Savory luncheon meat.',9900,8300,45,'can'),
  ('Tuna Flakes in Oil 155g','tuna-flakes-oil-155g','CG-004','4801000001049','canned-goods','Tuna flakes in vegetable oil.',3900,3100,70,'can'),
  ('Evaporated Milk 370ml','evaporated-milk-370ml','CG-005','4801000001056','canned-goods','Creamy evaporated filled milk.',3600,2900,90,'can'),
  ('Condensed Milk 300ml','condensed-milk-300ml','CG-006','4801000001063','canned-goods','Sweetened condensed creamer.',4200,3400,65,'can'),
  ('Potato Chips 100g','potato-chips-100g','SN-001','4801000002015','snacks','Crispy salted potato chips.',5900,4700,55,'pack'),
  ('Cheese Curls 90g','cheese-curls-90g','SN-002','4801000002022','snacks','Crunchy cheese-flavored curls.',4500,3500,60,'pack'),
  ('Chocolate Sandwich Cookies','choco-sandwich-cookies','SN-003','4801000002039','snacks','Chocolate cream sandwich cookies.',3200,2500,75,'pack'),
  ('Salted Peanuts 100g','salted-peanuts-100g','SN-004','4801000002046','snacks','Roasted and salted peanuts.',3000,2300,48,'pack'),
  ('Instant Noodles Beef','instant-noodles-beef','SN-005','4801000002053','snacks','Beef-flavored instant noodles.',1500,1100,200,'pack'),
  ('Crackers 250g','crackers-250g','SN-006','4801000002060','snacks','Lightly salted crackers.',5500,4400,40,'pack'),
  ('Bottled Water 500ml','bottled-water-500ml','BV-001','4801000003012','beverages','Purified drinking water.',1500,1000,180,'bottle'),
  ('Cola Softdrink 1.5L','cola-softdrink-15l','BV-002','4801000003029','beverages','Chilled cola soft drink.',7500,6200,50,'bottle'),
  ('Instant Coffee 3-in-1 (10s)','instant-coffee-3in1-10s','BV-003','4801000003036','beverages','Coffee mix, 10 sachets.',7900,6500,44,'pack'),
  ('Powdered Chocolate Drink 300g','powdered-choco-drink-300g','BV-004','4801000003043','beverages','Chocolate malt drink powder.',12500,10500,22,'pack'),
  ('Orange Juice Drink 1L','orange-juice-1l','BV-005','4801000003050','beverages','Refreshing orange juice drink.',8500,7000,30,'bottle'),
  ('Cooking Oil 1L','cooking-oil-1l','CC-001','4801000004019','condiments-cooking','Palm cooking oil.',11500,9800,52,'bottle'),
  ('Soy Sauce 385ml','soy-sauce-385ml','CC-002','4801000004026','condiments-cooking','Naturally brewed soy sauce.',3200,2500,66,'bottle'),
  ('Vinegar 385ml','vinegar-385ml','CC-003','4801000004033','condiments-cooking','Cane vinegar.',2800,2100,58,'bottle'),
  ('Banana Ketchup 320g','banana-ketchup-320g','CC-004','4801000004040','condiments-cooking','Sweet banana ketchup.',4500,3600,42,'bottle'),
  ('Iodized Salt 500g','iodized-salt-500g','CC-005','4801000004057','condiments-cooking','Fine iodized salt.',1800,1200,80,'pack'),
  ('Laundry Detergent Powder 1kg','laundry-powder-1kg','HH-001','4801000005016','household','Powder detergent for hand and machine wash.',15500,13000,26,'pack'),
  ('Dishwashing Liquid 500ml','dishwashing-liquid-500ml','HH-002','4801000005023','household','Grease-cutting dishwashing liquid.',9900,8200,33,'bottle'),
  ('Bleach 1L','bleach-1l','HH-003','4801000005030','household','All-purpose bleach.',6500,5200,29,'bottle'),
  ('Bath Soap 90g','bath-soap-90g','PC-001','4801000006013','personal-care','Moisturizing bath soap bar.',4200,3300,70,'bar'),
  ('Shampoo Sachet 12ml (6s)','shampoo-sachet-6s','PC-002','4801000006020','personal-care','Shampoo sachets, pack of 6.',4800,3800,54,'pack'),
  ('Toothpaste 150g','toothpaste-150g','PC-003','4801000006037','personal-care','Fluoride toothpaste.',10500,8800,31,'tube'),
  ('Bath Tissue 2-ply (4 rolls)','bath-tissue-4rolls','PC-004','4801000006044','personal-care','Soft 2-ply bathroom tissue.',8900,7200,38,'pack')
) as p(name, slug, sku, barcode, cat_slug, description, price_cents, cost_cents, stock, unit)
join public.categories c on c.slug = p.cat_slug;
