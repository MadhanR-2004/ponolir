from alembic import op
from sqlalchemy.util import await_only


def run(sql: str) -> None:
    """Runs several SQL statements at once, inside the transaction that Alembic already holds."""
    await_only(op.get_bind().connection.driver_connection.execute(sql))
