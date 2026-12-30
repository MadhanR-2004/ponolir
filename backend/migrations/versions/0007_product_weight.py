"""What a piece weighs when it is packed, for the delivery charge. Pieces already in the shop start at 100 g."""

from migrations.sql import run

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade():
    run(
        "alter table product add column weight_grams integer not null default 100 check (weight_grams between 1 and 30000);"
    )


def downgrade():
    run("alter table product drop column weight_grams;")
