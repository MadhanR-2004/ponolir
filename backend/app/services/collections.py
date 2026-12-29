import uuid

from app.core.errors import ApiError, not_found
from app.crud.products import CollectionRepository, ProductRepository
from app.models.products import Collection, Product
from app.schemas.base import image
from app.schemas.products import CollectionInfo, ProductRow
from app.services.base import CrudService
from app.services.products import ProductService


def info(c: Collection) -> CollectionInfo:
    return CollectionInfo(name=c.name, slug=c.slug, description=c.description, image=image(c.image_key, c.image_alt))


class CollectionService(CrudService[Collection]):
    repository, what = CollectionRepository, "Collection"

    async def active(self) -> list[CollectionInfo]:
        """A collection without its own photo shows the one of its first piece."""
        photos, out = await self.repo.first_photos(), []
        for c in await self.repo.all(Collection.is_active):
            shown = info(c)
            if shown.image is None and c.id in photos:
                shown.image = image(*photos[c.id])
            out.append(shown)
        return out

    async def by_slug(self, slug: str) -> Collection:
        c = await self.repo.by_slug(slug)
        if c is None:
            raise not_found("Collection")
        return c

    async def products(self, id_: uuid.UUID) -> list[ProductRow]:
        await self.get(id_)
        return await ProductService(self.db).rows_for(await self.repo.product_ids(id_))

    async def set_products(self, id_: uuid.UUID, ids: list[uuid.UUID]) -> list[uuid.UUID]:
        await self.get(id_)
        ids = list(dict.fromkeys(ids))
        if len(await ProductRepository(self.db).all(Product.id.in_(ids))) != len(ids):
            raise ApiError(400, "Choose products that exist", "ids")
        await self.repo.set_products(id_, ids)
        await self.db.commit()
        return ids
