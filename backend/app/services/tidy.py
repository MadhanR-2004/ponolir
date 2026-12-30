"""Work that nobody asks for but has to be done: every minute from main.py, or every day from cli.py."""

from datetime import timedelta

from fastapi import BackgroundTasks
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import storage
from app.core.security import utcnow
from app.db.base import Base
from app.db.session import get_sessionmaker
from app.services.payments import PaymentService

PHOTO_DAYS = 7  # long enough for a form that is still open, or a page that is still cached


async def tidy_orders() -> None:
    tasks = BackgroundTasks()
    async with get_sessionmaker()() as db:
        await PaymentService(db, tasks).tidy()
    await tasks()


async def used_photos(db: AsyncSession) -> set[str]:
    """Looks through every field of every table, so a new field with a photo can never be forgotten here."""
    found, pattern = set(), storage.KEY.pattern.strip("^$").replace("(jpg", "(?:jpg")
    for table in Base.metadata.tables:
        sql = f"select distinct (regexp_matches(t::text, :pattern, 'g'))[1] from {table} t"  # noqa: S608  (our own names)
        found.update(await db.scalars(text(sql), {"pattern": f"({pattern})"}))
    return found


async def remove_unused_photos(db: AsyncSession) -> int:
    old = await storage.older_than(utcnow() - timedelta(days=PHOTO_DAYS))
    used = await used_photos(db)
    if not used:  # an empty database next to a full folder is more likely a wrong setting than a wish
        return 0
    unused = [k for k in old if k not in used]
    for key in unused:
        await storage.delete(key)
    return len(unused)
