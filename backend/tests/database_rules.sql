-- Checks the rules inside the database itself. test_database.py runs this and undoes everything afterwards.
create temp table results (line text);
create function pg_temp.rejects(label text, stmt text) returns text language plpgsql as $$
begin
  begin execute stmt; set constraints all immediate; set constraints all deferred;
  exception when integrity_constraint_violation or invalid_text_representation or numeric_value_out_of_range then return 'PASS  refused: ' || label;
    when others then return 'FAIL  ' || label || ' -> unexpected error ' || sqlstate || ' ' || sqlerrm; end;
  return 'FAIL  accepted: ' || label;
end $$;
create function pg_temp.ok(label text, good boolean) returns text language sql as $$ select case when good then 'PASS  ' else 'FAIL  ' end || label $$;
create function pg_temp.cat(s text) returns uuid language sql as $$ select id from category where slug = s limit 1 $$;
create function pg_temp.p(s text) returns uuid language sql as $$ select id from product where slug = s $$;

insert into product(category_id, name, slug, price_paise, sizes) values
 (pg_temp.cat('daily-wear'),'Test ring','test-ring',2450000,'[{"size":"12","quantity":1},{"size":"13","quantity":2,"price_paise":2600000}]');
insert into product(category_id, name, slug, price_paise, quantity) values (pg_temp.cat('hoops'),'Test hoop','test-hoop',890000,5);
insert into users(email) values ('a@example.com'); insert into users(phone) values ('+919800000001');

insert into results select pg_temp.rejects(label, format('update product set %s where slug = ''test-ring''', change)) from (values
 ('price of zero','price_paise=0'), ('offer price above the price','sale_price_paise=2450000'),
 ('offer without a price','price_paise=null, sizes=''[]'', sale_price_paise=5'), ('size price without a product price','price_paise=null'),
 ('stock below zero','sizes=''[]'', quantity=-1'), ('parcel weight of zero','weight_grams=0'), ('parcel over 30 kg','weight_grams=30001'),
 ('same size twice','sizes=''[{"size":"S","quantity":1},{"size":"s","quantity":1}]'''), ('size without a quantity','sizes=''[{"size":"12"}]'''),
 ('size with an unknown field','sizes=''[{"size":"12","quantity":1,"x":1}]'''), ('size quantity as text','sizes=''[{"size":"12","quantity":"1"}]'''),
 ('empty size name','sizes=''[{"size":"","quantity":1}]'''), ('size offer above its price','sizes=''[{"size":"12","quantity":1,"price_paise":5,"sale_price_paise":6}]'''),
 ('sizes that are not a list','sizes=''{}'''), ('unknown occasion','occasions=''{party}'''),
 ('empty name','name='''''), ('name with spaces around it','name='' x '''), ('bad web address','slug=''Test Ring'''), ('publishing without a photo','status=''published''')) x(label, change);
insert into results select pg_temp.ok('total stock is added up from the sizes', (select quantity=3 from product where slug='test-ring'));
insert into results select pg_temp.ok('stock without sizes is kept', (select quantity=5 from product where slug='test-hoop'));

insert into product_image(product_id, image_key, image_alt) values (pg_temp.p('test-ring'), 'media/2026/12/'||repeat('a',32)||'.jpg', 'x');
update product set status='published' where slug='test-ring';
set constraints all immediate; set constraints all deferred;
insert into results select pg_temp.ok('publishing works with a photo', (select status='published' from product where slug='test-ring'));
insert into results select pg_temp.rejects('removing the last photo of a published product', 'delete from product_image');
insert into results select pg_temp.rejects('photo with a bad file name', $$insert into product_image(product_id,image_key,image_alt) values (pg_temp.p('test-hoop'),'../x.jpg','x')$$);

insert into results select pg_temp.ok('lowest size price is shown, with "From"', (select price_paise=2450000 and has_more_prices and not on_offer from product_price where product_id=pg_temp.p('test-ring')));
update product set sale_price_paise=2205000, sale_ends_at=now()+interval '1 day' where slug='test-ring';
insert into results select pg_temp.ok('offer price replaces the price', (select price_paise=2205000 and list_price_paise=2450000 and on_offer from product_price where product_id=pg_temp.p('test-ring')));
update product set sale_ends_at=now()-interval '1 second' where slug='test-ring';
insert into results select pg_temp.ok('offer stops by itself', (select price_paise=2450000 and not on_offer from product_price where product_id=pg_temp.p('test-ring')));
update product set price_paise=null where slug='test-hoop';
insert into results select pg_temp.ok('no price means price on request', (select price_paise is null and not has_more_prices from product_price where product_id=pg_temp.p('test-hoop')));
insert into results select pg_temp.ok('one price row per product', (select count(*) from product_price)=(select count(*) from product));

insert into results select pg_temp.rejects(label, stmt) from (values
 ('category inside its own sub-category', $$update category set parent_id=pg_temp.cat('daily-wear') where slug='rings'$$),
 ('category inside itself', $$update category set parent_id=id where slug='rings'$$),
 ('same sub-category twice', $$insert into category(parent_id,name,slug) values (pg_temp.cat('rings'),'x','daily-wear')$$),
 ('deleting a category with products', $$delete from category where slug='daily-wear'$$),
 ('user without email or phone', $$insert into users(name) values ('x')$$),
 ('email in capitals', $$insert into users(email) values ('B@example.com')$$),
 ('email used twice', $$insert into users(email) values ('a@example.com')$$),
 ('phone without country code', $$insert into users(phone) values ('9800000002')$$),
 ('admin without a password', $$update users set role='admin' where email='a@example.com'$$),
 ('plain password', $$update users set password_hash='secret' where email='a@example.com'$$),
 ('unknown role', $$update users set role='manager'$$),
 ('sixth code attempt', $$insert into login_otp(destination,purpose,code_hash,attempts,expires_at) values ('+919800000001','login',repeat('a',64),6,now()+interval '1 min')$$),
 ('code for a bad address', $$insert into login_otp(destination,purpose,code_hash,expires_at) values ('nobody','login',repeat('a',64),now()+interval '1 min')$$),
 ('enquiry with no contact', $$insert into enquiry(kind,name,consent_at) values ('general','x',now())$$),
 ('call without a phone', $$insert into enquiry(kind,name,email,consent_at) values ('call','x','a@b.co',now())$$),
 ('second row of site settings', $$insert into site_setting(id,store_name,company_name) values (2,'x','x')$$),
 ('unknown homepage section', $$insert into homepage_section(type,name) values ('popup','x')$$)) x(label, stmt);
insert into category(parent_id,name,slug) values (pg_temp.cat('earrings'),'Daily wear','daily-wear');
insert into results select pg_temp.ok('same sub-category name under another parent', (select count(*)=2 from category where slug='daily-wear'));

-- orders
create function pg_temp.u() returns uuid language sql as $$ select id from users where email = 'a@example.com' $$;
create function pg_temp.o() returns uuid language sql as $$ select id from orders where ship_name = 'Buyer' $$;
insert into orders(user_id,request_key,expires_at,subtotal_paise,shipping_paise,total_paise,tax_paise,ship_name,ship_phone,ship_line1,ship_city,ship_state,ship_pincode)
  values (pg_temp.u(), gen_random_uuid(), now()+interval '30 min', 1000, 0, 1000, 29, 'Buyer', '+919800000001', '1 Road', 'Bengaluru', 'Karnataka', '560001');
insert into order_item(order_id,product_id,name,price_paise,quantity) values (pg_temp.o(), pg_temp.p('test-ring'), 'Test ring', 1000, 1);
insert into payment(order_id,gateway,gateway_order_id,amount_paise) values (pg_temp.o(),'test','order_1',1000);
insert into order_event(order_id,status) values (pg_temp.o(),'pending_payment');
insert into address(user_id,name,phone,line1,city,state,pincode,is_default) values (pg_temp.u(),'x','+919800000001','x','x','Kerala','682001',true);
insert into cart_item(user_id,product_id,quantity) values (pg_temp.u(),pg_temp.p('test-ring'),1);
insert into results select pg_temp.ok('orders get a readable number', (select order_number ~ '^PON-[0-9]{6}$' from orders));
insert into results select pg_temp.rejects(label, stmt) from (values
 ('total that does not add up', $$update orders set total_paise=999$$),
 ('order that skips steps', $$update orders set status='shipped', invoice_number='26-27/00001', courier='x'$$),
 ('paid order without an invoice number', $$update orders set status='confirmed'$$),
 ('unpaid order without an end', $$update orders set expires_at=null$$),
 ('tracking link that is not https', $$update orders set tracking_url='http://x.test'$$),
 ('unknown state', $$update orders set ship_state='Atlantis'$$),
 ('bad pincode', $$update address set pincode='012345'$$),
 ('second default address', $$insert into address(user_id,name,phone,line1,city,state,pincode,is_default) values (pg_temp.u(),'x','+919800000001','x','x','Kerala','682001',true)$$),
 ('same piece twice in a bag', $$insert into cart_item(user_id,product_id,quantity) values (pg_temp.u(),pg_temp.p('test-ring'),1)$$),
 ('eleven of one piece', $$update cart_item set quantity=11$$),
 ('payment marked paid without its number', $$update payment set status='captured', paid_at=now()$$),
 ('same payment twice', $$insert into payment(order_id,gateway,gateway_order_id,amount_paise) values (pg_temp.o(),'test','order_1',1000)$$),
 ('refund of money that was not paid', $$insert into refund(payment_id,amount_paise,reason) select id,1,'x' from payment$$),
 ('changing the history of an order', $$update order_event set note='x'$$),
 ('deleting a product that was ordered', $$delete from product where slug='test-ring'$$),
 ('deleting a customer who ordered', $$delete from users where email='a@example.com'$$),
 ('photo shape that is far too tall', $$insert into product_image(product_id,image_key,image_alt,role,aspect_ratio) select id,'media/2026/01/'||repeat('a',32)||'.jpg','x','gallery',0.1 from product where slug='test-ring'$$),
 ('GST number in the wrong form', $$update site_setting set gstin='123'$$),
 ('own state without its shipping price', $$update site_setting set home_state='Karnataka'$$),
 ('shipping price of no state', $$update site_setting set home_shipping_fee_paise=4000$$)) x(label, stmt);
update payment set status='captured', paid_at=now(), gateway_payment_id='pay_1';
update orders set status='confirmed', invoice_number='26-27/00001', expires_at=null;
insert into refund(payment_id,amount_paise,reason) select id,600,'x' from payment;
insert into results select pg_temp.rejects(label, stmt) from (values
 ('refunds above the payment', $$insert into refund(payment_id,amount_paise,reason) select id,401,'x' from payment$$),
 ('order that goes back', $$update orders set status='pending_payment', expires_at=now()$$),
 ('sent without a courier', $$update orders set status='packed'; update orders set status='shipped'$$)) x(label, stmt);

insert into results select pg_temp.ok('every table with updated_at has its trigger', not exists (select 1 from information_schema.columns c where c.table_schema='public' and c.column_name='updated_at' and not exists (select 1 from pg_trigger t where t.tgrelid=format('public.%I',c.table_name)::regclass and t.tgname=c.table_name||'_updated_at')));
insert into results select pg_temp.ok('every link has an index', not exists (select 1 from pg_constraint c where c.contype='f' and c.connamespace='public'::regnamespace and not exists (select 1 from pg_index i where i.indrelid=c.conrelid and i.indkey[0]=c.conkey[1])));
insert into results select pg_temp.ok('21 tables', (select count(*)=21 from pg_tables where schemaname='public' and tablename <> 'alembic_version'));
