"""Removes metal, purity, colour, weight and the design code that joined one design in several metals.
The starting texts no longer speak of gold or hallmarks either; texts the admin has changed stay as they are."""

from migrations.sql import run

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    run(UP)


def downgrade():
    """Brings the empty columns back. What they held is only in a backup."""
    run(DOWN)


UP = r"""
alter table product drop column metal, drop column purity, drop column metal_colour, drop column gross_weight_g,
  drop column net_weight_g, drop column design_code;
drop type metal;
drop type purity;
drop domain grams;

create function pg_temp.plain(t text) returns text language sql as $$
  select replace(replace(replace(replace(replace(t,
    '"18K & 22K Gold", ', ''),
    '"BIS Hallmarked", ', ''),
    'made one at a time in Jaipur, hallmarked, priced', 'made one at a time in Jaipur, priced'),
    ' — refined in 18K gold and silver. ', '. '),
    ', in 18K gold and 925 silver, with', ', with') $$;
update homepage_section set content = pg_temp.plain(content::text)::jsonb,
  draft_content = pg_temp.plain(draft_content::text)::jsonb;
-- two of these three promises are about gold and hallmarks, so the section waits for new words
update homepage_section set is_active = false
  where type = 'commitments' and content::text like '%Recycled 18K and 22K gold%';
update site_setting set price_note = replace(price_note, ' · Hallmarked', ''),
  trust_line = array_remove(trust_line, 'BIS Hallmarked');
update category set description = pg_temp.plain(description) where description like '%18K gold and 925 silver%';
update page set status = 'draft' where slug = 'hallmarking';
drop function pg_temp.plain(text);
"""

DOWN = r"""
create type metal as enum ('gold','silver','platinum');
create type purity as enum ('18K','22K','925','950');
create domain grams as numeric(9,3) check (value > 0);
alter table product add column metal metal not null default 'gold', add column purity purity,
  add column metal_colour name_text, add column gross_weight_g grams, add column net_weight_g grams,
  add column design_code text constraint product_design_code_check check (design_code ~ '^[A-Z0-9][A-Z0-9-]{0,59}$'),
  add constraint product_purity_check check (purity is null or case metal
    when 'gold' then purity in ('18K','22K') when 'silver' then purity = '925' when 'platinum' then purity = '950' end),
  add constraint product_net_weight_g_check check (net_weight_g <= gross_weight_g);
alter table product alter column metal drop default;
create index on product (design_code) where design_code is not null;
"""
