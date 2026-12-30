"""The shape of the frame a product photo gets on the product page. Empty means the shop's usual 4:5."""

from migrations.sql import run

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade():
    run("alter table product_image add column aspect_ratio numeric(5,4) check (aspect_ratio between 0.4 and 3);")


def downgrade():
    run("alter table product_image drop column aspect_ratio;")
