import re
import unicodedata
import uuid
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import not_found


class Repository[M]:
    """Database access for one table. No business rules here, and no commit: the service decides that."""

    model: type[M]
    order_by: tuple = ()

    def __init__(self, db: AsyncSession):
        self.db = db

    async def get(self, id_) -> M | None:
        return await self.db.get(self.model, id_)

    async def must_get(self, id_, what: str = "Item") -> M:
        row = await self.get(id_)
        if row is None:
            raise not_found(what)
        return row

    async def all(self, *where) -> Sequence[M]:
        return (await self.db.scalars(select(self.model).where(*where).order_by(*self.order_by))).all()

    async def page(self, offset: int, limit: int, *where) -> tuple[Sequence[M], int]:
        total = await self.db.scalar(select(func.count()).select_from(self.model).where(*where))
        rows = await self.db.scalars(
            select(self.model).where(*where).order_by(*self.order_by).offset(offset).limit(limit)
        )
        return rows.all(), total or 0

    async def add(self, **values) -> M:
        row = self.model(**values)
        self.db.add(row)
        await self.db.flush()
        return row

    async def change(self, row: M, values: dict) -> M:
        for k, v in values.items():
            setattr(row, k, v)
        await self.db.flush()
        return row

    async def remove(self, row: M) -> None:
        await self.db.delete(row)
        await self.db.flush()

    async def free_slug(self, name: str, *where) -> str:
        """'Petal Ring' -> 'petal-ring', or 'petal-ring-2' when that is taken."""
        plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
        slug = re.sub(r"[^a-z0-9]+", "-", plain).strip("-")[:100].strip("-") or uuid.uuid4().hex[:8]
        column = self.model.slug
        taken = set(await self.db.scalars(select(column).where(column.op("~")(f"^{slug}(-[0-9]+)?$"), *where)))
        n, found = 2, slug
        while found in taken:
            found, n = f"{slug}-{n}", n + 1
        return found
