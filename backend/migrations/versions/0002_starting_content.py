"""The categories, homepage, pages and settings a new shop starts with. The admin can change all of it."""

from migrations.sql import run

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    run(SQL)


def downgrade():
    raise RuntimeError("Restore a backup instead: this content may have been edited since")


SQL = r"""
-- Starting data, taken from the mockup and design spec. The admin can change all of it.
-- No login is created here: run "python -m app.cli create-admin" in backend/.
insert into category(name, slug, sort_order) values
 ('Rings','rings',1),('Earrings','earrings',2),('Neckwear','neckwear',3),('Wristwear','wristwear',4),
 ('Footwear','footwear',5),('Others','others',6);
insert into category(parent_id, name, slug, sort_order)
  select c.id, x.name, x.slug, x.o from category c join (values
   ('rings','Engagement','engagement',1),('rings','Wedding bands','wedding-bands',2),('rings','Daily wear','daily-wear',3),
   ('earrings','Studs','studs',1),('earrings','Hoops','hoops',2),('earrings','Drops','drops',3),('earrings','Jhumkas','jhumkas',4),
   ('neckwear','Necklaces','necklaces',1),('neckwear','Chains','chains',2),('neckwear','Pendants','pendants',3),('neckwear','Mangalsutra','mangalsutra',4),
   ('wristwear','Bangles','bangles',1),('wristwear','Bracelets','bracelets',2),
   ('footwear','Anklets','anklets',1),('others','Nose pins','nose-pins',1),('others','Sets','sets',2)
  ) x(parent,name,slug,o) on x.parent = c.slug and c.parent_id is null;
-- the third level, for example Neckwear / Chains / Tulip chain
insert into category(parent_id, name, slug, sort_order)
  select c.id, x.name, x.slug, x.o from category c join (values
   ('chains','Tulip chain','tulip-chain',1),('chains','Double layer chain','double-layer-chain',2),
   ('chains','Heart chain','heart-chain',3),('chains','Solitaire chain','solitaire-chain',4),
   ('bracelets','Chain bracelet','chain-bracelet',1),('bracelets','Magnetic bracelet','magnetic-bracelet',2),
   ('bracelets','Adjustable bracelet','adjustable-bracelet',3),('bracelets','Kada bracelet','kada-bracelet',4),
   ('earrings','Dainty earring','dainty-earring',5)
  ) x(parent,name,slug,o) on x.parent = c.slug;

insert into collection(name, slug, sort_order) values ('The first twelve', 'the-first-twelve', 1);

insert into homepage_section(type, name, sort_order, content) values
 ('hero', 'Hero', 10, '{"topLine": ["Ponolir", "Launched Dec 2026 · Bengaluru & Jaipur"], "eyebrow": "The first collection", "title": "The quiet luxury *of*\nhand-set stones.", "text": "Pieces made one at a time in Jaipur, hallmarked, priced in plain rupees and meant to be worn for a decade.", "primary": {"label": "Shop the first collection", "url": "/collections/the-first-twelve"}, "secondary": {"label": "About the makers", "url": "/pages/the-makers"}, "bottomLine": ["Hand-set in Jaipur", "BIS Hallmarked", "Free annual care"]}'::jsonb),
 ('ticker', 'Moving banner', 20, '{"items": ["Hand-set in Jaipur", "18K & 22K Gold", "BIS Hallmarked", "Made one at a time", "Certified stones", "Free annual care", "Shipped from Bengaluru"], "dark": false}'::jsonb),
 ('category_grid', 'Shop by category', 30, '{"eyebrow": "What we make", "title": "Shop by *category*", "link": {"label": "View all", "url": "/shop"}}'::jsonb || jsonb_build_object('categoryIds', (select jsonb_agg(id order by sort_order) from category where parent_id is null and slug <> 'others'))),
 ('product_rail', 'New arrivals', 40, '{"eyebrow": "This week", "title": "New *arrivals*", "link": {"label": "See all new", "url": "/new-arrivals"}, "limit": 4, "background": "pearl"}'::jsonb),
 ('story', 'Our edit', 50, '{"eyebrow": "Our edit", "title": "Everyday pieces,\n*made to last*\nlonger than a season.", "text": "Our edit is a tight set of shapes we return to each season — the petal ring, the thread hoop, the three-bead chain — refined in 18K gold and silver. Each piece passes through four hands before it ships.", "link": {"label": "See the full edit", "url": "/collections/the-first-twelve"}, "images": []}'::jsonb),
 ('image_band', 'The stones', 60, '{"eyebrow": "The stones", "title": "*Every piece,*\nset by hand."}'::jsonb),
 ('product_rail', 'The first twelve', 70, '{"eyebrow": "Launch collection", "title": "The first *twelve*", "link": {"label": "See all twelve", "url": "/collections/the-first-twelve"}, "limit": 4, "background": "blush"}'::jsonb || jsonb_build_object('collectionId', (select id from collection where slug = 'the-first-twelve'))),
 ('offers', 'Pieces on offer', 80, '{"eyebrow": "Limited time", "title": "Pieces on *offer*", "link": {"label": "Shop all offers", "url": "/offers"}, "limit": 4, "note": "Offers valid until 31 March 2027. Prices inclusive of GST."}'::jsonb),
 ('occasions', 'Shop by moment', 90, '{"eyebrow": "For every occasion", "title": "Shop by *moment*", "tiles": [{"occasion": "everyday", "title": "Everyday", "linkLabel": "Shop everyday"}, {"occasion": "gifting", "title": "Gifting", "linkLabel": "Find a gift"}, {"occasion": "bridal", "title": "Bridal", "linkLabel": "The bridal edit"}]}'::jsonb),
 ('commitments', 'Three things we commit to', 100, '{"eyebrow": "Three things we commit to", "title": "Made *carefully,*\nmarked honestly.", "text": "We are new. These three things we commit to on every piece, from the first order.", "items": [{"title": "Materials, stated", "text": "Recycled 18K and 22K gold, 925 silver. Stones from Jaipur cutters we have worked with for eight years."}, {"title": "Hallmarked, certified", "text": "Every gold piece carries a BIS HUID. Certificates for diamonds above 0.20 ct ship with the piece."}, {"title": "Cared for, always", "text": "Free annual cleaning at our Bengaluru atelier. Replating and tightening for the life of the piece."}]}'::jsonb),
 ('ticker', 'Closing banner', 110, '{"items": ["Ponolir", "Launched 2026", "Ponolir", "Bengaluru & Jaipur", "Ponolir", "Fine Jewellery"], "dark": true}'::jsonb);

insert into page(title, slug) values ('Size guide','size-guide'),('Care','care'),('Shipping','shipping'),('Returns','returns'),
 ('The makers','the-makers'),('Hallmarking','hallmarking'),('Contact','contact'),('Privacy','privacy'),('Terms','terms');

insert into site_setting(store_name, company_name, tagline, price_note, trust_line, shipping_text, newsletter_text, footer_menu) values
 ('Ponolir', 'Ponolir Jewellers Pvt. Ltd.', 'Fine jewellery, made one piece at a time. Bengaluru & Jaipur.',
  'Inclusive of GST · Hallmarked · Free shipping', '{BIS Hallmarked,Certified stones,15-day returns}',
  'Free shipping across India. Returns are accepted within 15 days of delivery.', 'One quiet note each month.',
  '[{"heading": "Shop", "links": [{"label": "Rings", "url": "/shop/rings"}, {"label": "Earrings", "url": "/shop/earrings"}, {"label": "Neckwear", "url": "/shop/neckwear"}, {"label": "Collections", "url": "/collections"}]}, {"heading": "Help", "links": [{"label": "Size guide", "url": "/pages/size-guide"}, {"label": "Care", "url": "/pages/care"}, {"label": "Shipping", "url": "/pages/shipping"}, {"label": "Returns", "url": "/pages/returns"}]}, {"heading": "About", "links": [{"label": "The makers", "url": "/pages/the-makers"}, {"label": "Hallmarking", "url": "/pages/hallmarking"}, {"label": "Contact", "url": "/pages/contact"}]}, {"heading": null, "links": [{"label": "Privacy", "url": "/pages/privacy"}, {"label": "Terms", "url": "/pages/terms"}, {"label": "Shipping", "url": "/pages/shipping"}]}]');
"""
