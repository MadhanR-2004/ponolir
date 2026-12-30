"""The admin decides the order of the new arrivals. Freshly ticked pieces have 0, so they come first."""

from migrations.sql import run

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    run("alter table product add column new_arrival_order integer not null default 0 check (new_arrival_order >= 0);")


def downgrade():
    run("alter table product drop column new_arrival_order;")
