"""Add, edit, list and remove for simple tables, so each service only writes what is special about it."""

import uuid

from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ValidationError

from app.core.storage import require_images
from app.crud.base import Repository
from app.db.session import DB


def merged[S: BaseModel](schema: type[S], current: dict, patch: BaseModel) -> S:
    """Check the whole record as it will be after the change, so rules between fields always hold."""
    try:
        return schema.model_validate(current | patch.model_dump(exclude_unset=True))
    except ValidationError as e:
        raise RequestValidationError(e.errors()) from e


class CrudService[M]:
    repository: type[Repository]
    what: str  # used in "... not found"
    slug_from: str = "name"

    def __init__(self, db: DB):
        self.db, self.repo = db, self.repository(db)

    async def rows(self):
        return await self.repo.all()

    async def get(self, id_: uuid.UUID) -> M:
        return await self.repo.must_get(id_, self.what)

    async def new_slug(self, values: dict) -> str:
        return await self.repo.free_slug(values[self.slug_from])

    async def create(self, data: BaseModel) -> M:
        values = data.model_dump()
        await require_images([values.get("image_key")])
        row = await self.repo.add(**values, slug=await self.new_slug(values))
        await self.db.commit()
        return row

    async def update(self, id_: uuid.UUID, data: BaseModel) -> M:
        """The web address stays the same when the name changes, so shared links keep working."""
        row, values = await self.get(id_), data.model_dump(exclude_unset=True)
        if values.get("image_key") and values["image_key"] != row.image_key:
            await require_images([values["image_key"]])
        await self.repo.change(row, values)
        await self.db.commit()
        return row

    async def delete(self, id_: uuid.UUID) -> None:
        await self.repo.remove(await self.get(id_))
        await self.db.commit()
