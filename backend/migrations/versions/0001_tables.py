"""The first version of the tables, with their types, rules, triggers and the price view."""

from migrations.sql import run

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    run(SQL)


def downgrade():
    raise RuntimeError("Restore a backup instead: undoing the first version would delete every table")


SQL = r"""
-- PostgreSQL 13 or newer. The fields are explained in docs/DATABASE.md.
--
--   * Names are singular and in snake_case, except "users" because "user" is reserved in SQL.
--   * Fixed lists are enums. Every other kind of value has one type below, so its rule is written once.
--     The API checks the same limits first: backend/app/schemas/base.py.
--   * Money is in paise, weights in grams, times in timestamptz.
--   * Photos are not stored here: image_key points to the file in object storage.

-- ---------------------------------------------------------------- fixed lists
create type user_role as enum ('customer','admin');
create type metal as enum ('gold','silver','platinum');
create type purity as enum ('18K','22K','925','950');
create type occasion as enum ('everyday','gifting','bridal');
create type publish_status as enum ('draft','published','archived');
create type image_role as enum ('gallery','worn');
create type section_type as enum
  ('hero','ticker','category_grid','product_rail','offers','story','image_band','occasions','commitments');
create type enquiry_kind as enum ('product','call','general');
create type enquiry_status as enum ('new','contacted','closed');
create type otp_purpose as enum ('login','password_reset');

-- ---------------------------------------------------------------- value types
create domain name_text as text check (char_length(value) between 1 and 200 and value = btrim(value) and value !~ '[[:cntrl:]]');
create domain short_text as text check (char_length(value) <= 300);
create domain long_text as text check (char_length(value) <= 20000);
create domain slug_text as text check (char_length(value) <= 120 and value ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
create domain image_key as text check (value ~ '^media/[0-9]{4}/[0-9]{2}/[0-9a-f]{32}\.(jpg|png|webp|avif)$');
create domain email_text as text check (char_length(value) <= 254 and value = lower(value) and value ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');
create domain phone_text as text check (value ~ '^\+[1-9][0-9]{7,14}$');
create domain hash_text as text check (value ~ '^[0-9a-f]{64}$');
create domain paise as bigint check (value between 1 and 1000000000000);
create domain grams as numeric(9,3) check (value > 0);
create domain stock_number as int check (value between 0 and 1000000);
create domain sort_number as int check (value between 0 and 100000);

-- product.sizes: [{"size":"12","quantity":1,"price_paise":null,"sale_price_paise":null}, ...]
create function sizes_are_valid(sizes jsonb) returns boolean language plpgsql immutable as $$
declare s jsonb; price numeric; sale numeric;
begin
  if jsonb_typeof(sizes) <> 'array' or jsonb_array_length(sizes) > 50 then return false; end if;
  for s in select * from jsonb_array_elements(sizes) loop
    if jsonb_typeof(s) <> 'object' or s - '{size,quantity,price_paise,sale_price_paise}'::text[] <> '{}'
       or jsonb_typeof(s->'size') is distinct from 'string' or (s->>'size') !~ '^[^[:space:][:cntrl:]]([^[:cntrl:]]{0,38}[^[:space:][:cntrl:]])?$'
       or jsonb_typeof(s->'quantity') is distinct from 'number' or (s->>'quantity') !~ '^[0-9]{1,7}$' or (s->>'quantity')::int > 1000000
       or coalesce(jsonb_typeof(s->'price_paise'), 'null') not in ('number','null')
       or coalesce(jsonb_typeof(s->'sale_price_paise'), 'null') not in ('number','null') then return false; end if;
    price := (s->>'price_paise')::numeric; sale := (s->>'sale_price_paise')::numeric;
    if price not between 1 and 1000000000000 or price <> trunc(price) or sale < 1 or sale <> trunc(sale)
       or (sale is not null and (price is null or sale >= price)) then return false; end if;
  end loop;
  return (select count(*) = count(distinct lower(x->>'size')) from jsonb_array_elements(sizes) x);
end $$;

-- ---------------------------------------------------------------- users
create table users (
  id uuid primary key default gen_random_uuid(),
  role user_role not null default 'customer',
  name name_text,
  email email_text unique,
  email_verified_at timestamptz,
  phone phone_text unique,
  phone_verified_at timestamptz,
  password_hash text constraint users_password_hash_check check (password_hash like '$argon2%'),
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint users_contact_check check (email is not null or phone is not null),
  constraint users_password_needs_email_check check (password_hash is null or email is not null),
  constraint users_admin_login_check check (role <> 'admin' or (email is not null and password_hash is not null))
);
create table user_session (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash hash_text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint user_session_expires_at_check check (expires_at > created_at)
);
create table login_otp (
  id uuid primary key default gen_random_uuid(),
  destination text not null constraint login_otp_destination_check
    check (destination ~ '^\+[1-9][0-9]{7,14}$' or (destination = lower(destination) and destination ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  purpose otp_purpose not null,
  code_hash hash_text not null,
  attempts int not null default 0 constraint login_otp_attempts_check check (attempts between 0 and 5),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  constraint login_otp_expires_at_check check (expires_at > created_at)
);

-- ---------------------------------------------------------------- products
create table category (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references category(id),      -- empty = main category
  name name_text not null,
  slug slug_text not null,
  description long_text,
  image_key image_key,
  image_alt short_text,
  sort_order sort_number not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table product (
  id uuid primary key default gen_random_uuid(),
  -- basic details
  name name_text not null,
  slug slug_text not null unique,
  category_id uuid not null references category(id),
  short_description short_text,
  description long_text,
  care_notes long_text,
  status publish_status not null default 'draft',
  -- metal and weight
  metal metal not null,
  purity purity,
  metal_colour name_text,
  gross_weight_g grams,
  net_weight_g grams,
  -- sizes and stock
  sizes jsonb not null default '[]' constraint product_sizes_check check (sizes_are_valid(sizes)),
  quantity stock_number not null default 0,    -- the total; added up from sizes when there are any
  -- price and offer, always typed in by the admin
  price_paise paise,                           -- empty = "Price on request"
  sale_price_paise paise,                      -- filled = on offer
  sale_ends_at timestamptz,                    -- empty = no end date
  -- where the product appears
  is_new_arrival boolean not null default false,
  occasions occasion[] not null default '{}',
  design_code text constraint product_design_code_check check (design_code ~ '^[A-Z0-9][A-Z0-9-]{0,59}$'),
  search tsvector generated always as (
    setweight(to_tsvector('english', name::text), 'A') ||
    setweight(to_tsvector('english', coalesce(short_description::text,'') || ' ' || coalesce(description::text,'')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_purity_check check (purity is null or case metal
    when 'gold' then purity in ('18K','22K') when 'silver' then purity = '925' when 'platinum' then purity = '950' end),
  constraint product_net_weight_g_check check (net_weight_g <= gross_weight_g),
  constraint product_sale_price_paise_check check (sale_price_paise is null or (price_paise is not null and sale_price_paise < price_paise)),
  constraint product_size_price_check check (price_paise is not null or not jsonb_path_exists(sizes, '$[*].price_paise ? (@ != null)')),
  constraint product_occasions_check check (cardinality(occasions) <= 20 and array_position(occasions, null) is null)
);
create table product_image (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references product(id) on delete cascade,
  image_key image_key not null,
  image_alt short_text not null,
  role image_role not null default 'gallery',
  caption short_text,
  sort_order sort_number not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_image_key unique (product_id, image_key)
);
create table collection (
  id uuid primary key default gen_random_uuid(),
  name name_text not null,
  slug slug_text not null unique,
  description long_text,
  image_key image_key,
  image_alt short_text,
  sort_order sort_number not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table collection_product (
  collection_id uuid not null references collection(id) on delete cascade,
  product_id uuid not null references product(id) on delete cascade,
  sort_order sort_number not null default 0,
  primary key (collection_id, product_id)
);

-- ---------------------------------------------------------------- customer actions
create table wishlist_item (
  user_id uuid not null references users(id) on delete cascade,
  product_id uuid not null references product(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
create table enquiry (                         -- nothing depends on this table, so it can be removed once payments are live
  id uuid primary key default gen_random_uuid(),
  reference_no bigint generated always as identity (start with 1001) unique,
  kind enquiry_kind not null,
  product_id uuid references product(id),
  size name_text,
  user_id uuid references users(id) on delete set null,
  name name_text not null,
  phone phone_text,
  email email_text,
  message text constraint enquiry_message_check check (char_length(message) <= 2000),
  preferred_at timestamptz,
  consent_at timestamptz not null,
  status enquiry_status not null default 'new',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint enquiry_contact_check check (phone is not null or email is not null),
  constraint enquiry_phone_check check (kind <> 'call' or phone is not null),
  constraint enquiry_product_id_check check (kind <> 'product' or product_id is not null)
);
create table newsletter_subscriber (
  id uuid primary key default gen_random_uuid(),
  email email_text not null unique,
  consent_at timestamptz not null default now(),
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- website
create table homepage_section (                -- the API checks the content of each type: schemas/homepage.py
  id uuid primary key default gen_random_uuid(),
  type section_type not null,
  name name_text not null,
  content jsonb not null default '{}' constraint homepage_section_content_check
    check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 40000),
  draft_content jsonb constraint homepage_section_draft_content_check
    check (jsonb_typeof(draft_content) = 'object' and octet_length(draft_content::text) <= 40000),
  sort_order sort_number not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table page (
  id uuid primary key default gen_random_uuid(),
  title name_text not null,
  slug slug_text not null unique,
  body long_text not null default '',
  status publish_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table site_setting (
  id int primary key default 1 constraint site_setting_one_row_check check (id = 1),
  store_name name_text not null,
  company_name name_text not null,
  tagline short_text,
  phone phone_text,
  email email_text,
  price_note short_text,
  trust_line text[] not null default '{}' constraint site_setting_trust_line_check
    check (cardinality(trust_line) <= 6 and array_position(trust_line, null) is null),
  shipping_text long_text,
  newsletter_text short_text,
  footer_menu jsonb not null default '[]' constraint site_setting_footer_menu_check
    check (jsonb_typeof(footer_menu) = 'array' and octet_length(footer_menu::text) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- indexes
create unique index category_slug_key on category (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'), slug);
create index on category (parent_id, sort_order);
create index on user_session (user_id);
create index on user_session (expires_at);
create index on login_otp (destination, purpose, created_at desc);
create index on login_otp (expires_at);
create index on product (category_id, status, created_at desc);
create index on product (status, created_at desc);
create index on product (created_at desc) where is_new_arrival and status = 'published';
create index on product (created_at desc) where sale_price_paise is not null and status = 'published';
create index on product (design_code) where design_code is not null;
create index on product using gin (search);
create index on product using gin (occasions);
create index on product_image (product_id, sort_order);
create index on collection_product (product_id);
create index on wishlist_item (product_id);
create index on enquiry (status, created_at desc);
create index on enquiry (product_id);
create index on enquiry (user_id);
create index on homepage_section (sort_order);

-- ---------------------------------------------------------------- rules that need more than one row or table
create function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
do $$ declare t text; begin
  for t in select table_name from information_schema.columns
           where table_schema = current_schema() and column_name = 'updated_at' loop
    execute format('create trigger %I before update on %I for each row execute function set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

-- a category can never end up inside itself
create function category_no_cycle() returns trigger language plpgsql as $$
begin
  if new.parent_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('category_tree'));
  if exists (
    with recursive up as (
      select id, parent_id from category where id = new.parent_id
      union
      select c.id, c.parent_id from category c join up on c.id = up.parent_id
    ) select 1 from up where id = new.id
  ) or new.parent_id = new.id then
    raise exception 'A category cannot be placed inside itself' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger category_no_cycle before insert or update of parent_id on category
  for each row execute function category_no_cycle();

-- the total always matches the sizes
create function product_total_quantity() returns trigger language plpgsql as $$
begin
  if sizes_are_valid(new.sizes) and jsonb_array_length(new.sizes) > 0 then
    select sum((s->>'quantity')::int) into new.quantity from jsonb_array_elements(new.sizes) s;
  end if;
  return new;
end $$;
create trigger product_total_quantity before insert or update of sizes, quantity on product
  for each row execute function product_total_quantity();

-- a published product always has a photo; checked when the change is saved, so the photo can be added in the same step
create function product_needs_photo() returns trigger language plpgsql as $$
declare v_id uuid;
begin
  if tg_table_name = 'product' then v_id := new.id; else v_id := old.product_id; end if;
  if exists (select 1 from product where id = v_id and status = 'published')
     and not exists (select 1 from product_image where product_id = v_id and role = 'gallery') then
    raise exception 'A published product needs at least one photo' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger product_needs_photo after insert or update of status on product
  deferrable initially deferred for each row execute function product_needs_photo();
create constraint trigger product_needs_photo after delete or update on product_image
  deferrable initially deferred for each row execute function product_needs_photo();

-- ---------------------------------------------------------------- the price to show now
-- One row per product: the lowest current price, and the price before the offer.
create view product_price as
select p.id as product_id, best.price_paise, best.list_price_paise, best.has_more_prices, best.on_offer,
       case when best.on_offer then p.sale_ends_at end as offer_ends_at
from product p
cross join lateral (
  select min(coalesce(o.sale, o.list)) as price_paise,
         (array_agg(o.list order by coalesce(o.sale, o.list), o.list desc))[1] as list_price_paise,
         count(distinct coalesce(o.sale, o.list)) > 1 as has_more_prices,
         count(o.sale) > 0 as on_offer
  from (
    -- one row per size, or one for the product when it has no sizes
    select coalesce((s->>'price_paise')::bigint, p.price_paise) as list,
           case when p.sale_ends_at <= now() then null
                when s->>'price_paise' is null then p.sale_price_paise
                else (s->>'sale_price_paise')::bigint end as sale
    from jsonb_array_elements(case when jsonb_array_length(p.sizes) = 0 then '[{}]' else p.sizes end) s
  ) o
) best;
"""
