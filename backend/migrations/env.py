import asyncio

from alembic import context
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

import app.models  # noqa: F401  (loads every table)
from app.core.config import get_settings
from app.db.base import Base


def include(obj, name, type_, reflected, compare_to) -> bool:
    """What --autogenerate compares. Indexes and rules between fields are written by hand in the migrations,
    so it must not suggest deleting them. product.search is filled by PostgreSQL itself."""
    only_in_database = reflected and compare_to is None
    by_hand = type_ in ("index", "unique_constraint")
    return not (only_in_database and (by_hand or (type_ == "column" and name == "search")))


def run(connection):
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        include_object=include,
        compare_type=False,  # our own value types, such as name_text, are not known to the models
        transaction_per_migration=True,
    )
    with context.begin_transaction():
        context.run_migrations()


async def main():
    engine = create_async_engine(get_settings().database_url, poolclass=NullPool)
    async with engine.connect() as c:
        await c.run_sync(run)
    await engine.dispose()


asyncio.run(main())
