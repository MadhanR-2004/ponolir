"""What the pieces are made of, shown on every product."""

from migrations.sql import run

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade():
    run("alter table site_setting add column material_text long_text;")


def downgrade():
    run("alter table site_setting drop column material_text;")
