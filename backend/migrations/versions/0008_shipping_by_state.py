"""A shipping price for the shop's own state. shipping_fee_paise is then the price for all other states."""

from migrations.sql import run

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade():
    run("""
alter table site_setting add column home_state indian_state, add column home_shipping_fee_paise paise_or_zero,
  add constraint site_setting_home_shipping_check check ((home_state is null) = (home_shipping_fee_paise is null));
""")


def downgrade():
    run("alter table site_setting drop column home_state, drop column home_shipping_fee_paise;")
