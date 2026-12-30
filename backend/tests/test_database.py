from pathlib import Path

import asyncpg
from conftest import RULES_URL, command
from sqlalchemy import inspect

import app.models  # noqa: F401  (loads every table)
from app.db.base import Base
from app.db.session import get_engine

IGNORED = {("product", "search")}  # filled by PostgreSQL itself


async def test_models_match_the_database():
    """Same tables, columns, required fields and enum values, so code and SQL cannot drift apart."""

    def read(connection):
        i = inspect(connection)
        columns = {
            (t, c["name"]): c["nullable"]
            for t in i.get_table_names()
            if t != "alembic_version"
            for c in i.get_columns(t)
        }
        return columns, {e["name"]: list(e["labels"]) for e in i.get_enums()}

    async with get_engine().connect() as c:
        real, enums = await c.run_sync(read)
    tables = Base.metadata.tables.values()
    ours = {(t.name, c.name): c.nullable for t in tables for c in t.columns}
    assert {k: v for k, v in real.items() if k not in IGNORED} == {k: v for k, v in ours.items() if k not in IGNORED}
    used = {c.type.name: list(c.type.enums) for t in tables for c in t.columns if hasattr(c.type, "enums")}
    assert used and all(enums[name] == values for name, values in used.items())


def test_api_description_has_unique_names():
    from app.main import app

    names = [o["operationId"] for path in app.openapi()["paths"].values() for o in path.values()]
    assert len(names) == len(set(names))


async def test_the_database_enforces_its_own_rules():
    c = await asyncpg.connect(RULES_URL.replace("+asyncpg", ""))
    work = c.transaction()
    await work.start()
    try:
        await c.execute((Path(__file__).parent / "database_rules.sql").read_text())
        lines = [r["line"] for r in await c.fetch("select line from results")]
    finally:
        await work.rollback()
        await c.close()
    assert [x for x in lines if not x.startswith("PASS")] == []
    assert len(lines) == 70


def test_autogenerate_has_nothing_to_suggest():
    """If this fails, a model was changed without a migration: run alembic revision --autogenerate."""
    command(["alembic", "check"], RULES_URL)
