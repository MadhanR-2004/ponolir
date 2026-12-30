"""Bag, addresses, orders, payments and refunds. Enquiries keep only calls and messages, because pieces can now be bought.
There is no return policy, so the starting texts no longer promise returns; texts the admin has changed stay as they are."""

from migrations.sql import run

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    run(UP)


def downgrade():
    """Only while no order exists, because orders and payments must never be lost."""
    run(DOWN)


UP = r"""
create type order_status as enum ('pending_payment','confirmed','packed','shipped','delivered','cancelled');
create type payment_gateway as enum ('razorpay','test');           -- test: a pretend payment, for development only
create type payment_status as enum ('created','captured','failed');
create type refund_status as enum ('pending','processed','failed');
create type indian_state as enum (
  'Andaman and Nicobar Islands','Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chandigarh','Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jammu and Kashmir',
  'Jharkhand','Karnataka','Kerala','Ladakh','Lakshadweep','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram',
  'Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh',
  'Uttarakhand','West Bengal');
create domain paise_or_zero as bigint check (value between 0 and 1000000000000);
create domain percent as numeric(4,2) check (value between 0 and 99);
create domain pincode_text as text check (value ~ '^[1-9][0-9]{5}$');
create domain line_quantity as int check (value between 1 and 10);
create domain gateway_ref as text check (value ~ '^[A-Za-z0-9_-]{1,64}$');

create table address (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  name name_text not null,
  phone phone_text not null,
  line1 name_text not null,
  line2 name_text,
  city name_text not null,
  state indian_state not null,
  pincode pincode_text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table cart_item (                       -- no price here: the bag always shows today's price
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  product_id uuid not null references product(id) on delete cascade,
  size name_text,
  quantity line_quantity not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create sequence order_number_seq;
create table orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default 'PON-' || lpad(nextval('order_number_seq')::text, 6, '0')
    constraint orders_order_number_check check (order_number ~ '^PON-[0-9]{6,12}$'),
  user_id uuid not null references users(id),
  status order_status not null default 'pending_payment',
  request_key uuid not null unique,            -- made by the browser, so a double click gives one order
  expires_at timestamptz,                      -- an order that is not paid by then is cancelled
  -- money
  subtotal_paise paise not null,
  shipping_paise paise_or_zero not null,
  total_paise paise not null,
  tax_paise paise_or_zero not null,            -- the GST that is already inside the total
  -- where it goes: a copy, so a later change of address does not touch it
  email email_text,
  ship_name name_text not null,
  ship_phone phone_text not null,
  ship_line1 name_text not null,
  ship_line2 name_text,
  ship_city name_text not null,
  ship_state indian_state not null,
  ship_pincode pincode_text not null,
  -- delivery and invoice
  courier name_text,
  tracking_number name_text,
  tracking_url text constraint orders_tracking_url_check check (tracking_url ~ '^https://[^[:space:]]+$' and char_length(tracking_url) <= 500),
  invoice_number text unique constraint orders_invoice_number_check check (invoice_number ~ '^[0-9]{2}-[0-9]{2}/[0-9]{5,9}$'),
  admin_note text constraint orders_admin_note_check check (char_length(admin_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_total_check check (total_paise = subtotal_paise + shipping_paise),
  constraint orders_tax_check check (tax_paise < total_paise),
  constraint orders_expires_at_check check (status <> 'pending_payment' or expires_at is not null),
  constraint orders_invoice_check check (status in ('pending_payment','cancelled') or invoice_number is not null),
  constraint orders_courier_check check (status not in ('shipped','delivered') or courier is not null)
);
create table order_item (                      -- a copy of what was bought, as it was that day
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid not null references product(id),
  name name_text not null,
  size name_text,
  image_key image_key,
  price_paise paise not null,
  quantity line_quantity not null,
  gst_rate percent not null default 0,
  hsn_code text constraint order_item_hsn_code_check check (hsn_code ~ '^[0-9]{4,8}$'),
  sort_order sort_number not null default 0,
  created_at timestamptz not null default now()
);
create table payment (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id),
  gateway payment_gateway not null,
  gateway_order_id gateway_ref not null,
  gateway_payment_id gateway_ref,
  status payment_status not null default 'created',
  amount_paise paise not null,
  method name_text,
  error short_text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_gateway_order_id_key unique (gateway, gateway_order_id),
  constraint payment_gateway_payment_id_key unique (gateway, gateway_payment_id),
  constraint payment_paid_check check ((status = 'captured') = (paid_at is not null) and (paid_at is null or gateway_payment_id is not null))
);
create table refund (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references payment(id),
  amount_paise paise not null,
  status refund_status not null default 'pending',
  gateway_refund_id gateway_ref unique,
  reason name_text not null,
  made_by uuid references users(id),           -- empty = automatic
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table order_event (                     -- only ever added to
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  status order_status not null,
  note short_text,
  user_id uuid references users(id),           -- empty = automatic
  created_at timestamptz not null default clock_timestamp()
);

create index on address (user_id, created_at desc);
create unique index address_default_key on address (user_id) where is_default;
create unique index cart_item_key on cart_item (user_id, product_id, coalesce(size, ''));
create index on cart_item (product_id);
create index on orders (user_id, created_at desc);
create index on orders (status, created_at desc);
create index on orders (created_at desc);
create index on orders (expires_at) where status = 'pending_payment';
create index on order_item (order_id, sort_order);
create index on order_item (product_id);
create index on payment (order_id, created_at desc);
create index on orders (invoice_number text_pattern_ops);
create index on refund (payment_id);
create index on refund (made_by);
create index on order_event (user_id);
create index on refund (created_at) where status = 'pending';
create index on order_event (order_id, created_at);

do $$ declare t text; begin
  foreach t in array array['address','cart_item','orders','payment','refund'] loop
    execute format('create trigger %I before update on %I for each row execute function set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

-- an order only moves forward; a cancelled one comes back only when its money still arrives
create function order_status_moves() returns trigger language plpgsql as $$
begin
  if new.status <> old.status and (old.status::text, new.status::text) not in (
    ('pending_payment','confirmed'), ('confirmed','packed'), ('packed','shipped'), ('shipped','delivered'),
    ('pending_payment','cancelled'), ('confirmed','cancelled'), ('packed','cancelled'), ('cancelled','confirmed')) then
    raise exception 'An order cannot go from % to %', replace(old.status::text, '_', ' '), replace(new.status::text, '_', ' ')
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger order_status_moves before update of status on orders
  for each row execute function order_status_moves();

-- refunds never add up to more than was paid
create function refund_within_payment() returns trigger language plpgsql as $$
declare paid bigint; given numeric;
begin
  select amount_paise into paid from payment where id = new.payment_id and status = 'captured' for update;
  select coalesce(sum(amount_paise), 0) into given from refund
    where payment_id = new.payment_id and status <> 'failed' and id <> new.id;
  if paid is null or (new.status <> 'failed' and given + new.amount_paise > paid) then
    raise exception 'A refund cannot be more than what was paid' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger refund_within_payment before insert or update of amount_paise, status, payment_id on refund
  for each row execute function refund_within_payment();

create function order_event_is_history() returns trigger language plpgsql as $$
begin raise exception 'The history of an order cannot be changed' using errcode = 'check_violation'; end $$;
create trigger order_event_is_history before update on order_event
  for each row execute function order_event_is_history();

alter table site_setting
  add column shipping_fee_paise paise_or_zero not null default 0,
  add column free_shipping_above_paise paise,
  add column gst_rate percent not null default 0,
  add column hsn_code text constraint site_setting_hsn_code_check check (hsn_code ~ '^[0-9]{4,8}$'),
  add column gstin text constraint site_setting_gstin_check check (gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$');

-- enquiries about a piece become plain messages that name the piece
update enquiry e set message = left('About ' || p.name || coalesce(', size ' || e.size, '') || coalesce(E'\n\n' || e.message, ''), 2000)
  from product p where p.id = e.product_id;
alter table enquiry drop constraint enquiry_product_id_check, drop constraint enquiry_phone_check, drop column product_id, drop column size;
alter type enquiry_kind rename to enquiry_kind_old;
create type enquiry_kind as enum ('call','general');
alter table enquiry alter column kind type enquiry_kind using (case kind::text when 'product' then 'general' else kind::text end)::enquiry_kind;
drop type enquiry_kind_old;
alter table enquiry add constraint enquiry_phone_check check (kind <> 'call' or phone is not null);

update site_setting set trust_line = array_remove(trust_line, '15-day returns'),
  shipping_text = replace(shipping_text, ' Returns are accepted within 15 days of delivery.', '');
update page set status = 'draft' where slug = 'returns';
update page set body = replace(body, 'send us an enquiry from any product page', 'write to us here') where slug = 'contact';
"""

DOWN = r"""
do $$ begin
  if exists (select 1 from orders) then raise exception 'There are orders, so this step cannot be undone'; end if;
end $$;
drop table order_event, refund, payment, order_item, orders, cart_item, address;
drop sequence order_number_seq;
drop function order_status_moves, refund_within_payment, order_event_is_history;
alter table site_setting drop column shipping_fee_paise, drop column free_shipping_above_paise, drop column gst_rate,
  drop column hsn_code, drop column gstin;
drop type order_status, payment_gateway, payment_status, refund_status, indian_state;
drop domain paise_or_zero, percent, pincode_text, line_quantity, gateway_ref;
alter table enquiry drop constraint enquiry_phone_check;
alter type enquiry_kind rename to enquiry_kind_old;
create type enquiry_kind as enum ('product','call','general');
alter table enquiry alter column kind type enquiry_kind using kind::text::enquiry_kind;
drop type enquiry_kind_old;
alter table enquiry add column product_id uuid references product(id), add column size name_text,
  add constraint enquiry_phone_check check (kind <> 'call' or phone is not null),
  add constraint enquiry_product_id_check check (kind <> 'product' or product_id is not null);
create index on enquiry (product_id);
"""
