import uuid

from app.core.errors import ApiError, not_found
from app.crud.products import CategoryRepository
from app.models.products import Category
from app.schemas.base import image
from app.schemas.products import CategoryNode
from app.services.base import CrudService


class CategoryService(CrudService[Category]):
    repository, what = CategoryRepository, "Category"

    async def new_slug(self, values: dict) -> str:
        return await self.repo.free_slug(values["name"], Category.parent_id.is_not_distinct_from(values["parent_id"]))

    async def update(self, id_, data):
        """Moving a category can clash with a neighbour's web address, so the slug is made again only then."""
        row, values = await self.get(id_), data.model_dump(exclude_unset=True)
        if "parent_id" in values and values["parent_id"] != row.parent_id:
            neighbours = Category.parent_id.is_not_distinct_from(values["parent_id"])
            if await self.repo.all(neighbours, Category.slug == row.slug, Category.id != id_):
                raise ApiError(409, "There is already a category with this web address there", "parentId", "DUPLICATE")
        return await super().update(id_, data)

    async def tree(self) -> list[CategoryNode]:
        children: dict[uuid.UUID | None, list[Category]] = {}
        for c in await self.repo.all(Category.is_active):
            children.setdefault(c.parent_id, []).append(c)
        counts = await self.repo.counts()

        def build(parent: uuid.UUID | None, prefix: str) -> list[CategoryNode]:
            nodes = []
            for c in children.get(parent, []):
                below = build(c.id, f"{prefix}{c.slug}/")
                nodes.append(
                    CategoryNode(
                        id=c.id,
                        name=c.name,
                        path=prefix + c.slug,
                        description=c.description,
                        image=image(c.image_key, c.image_alt),
                        product_count=counts.get(c.id, 0) + sum(n.product_count for n in below),
                        children=below,
                    )
                )
            return nodes

        return build(None, "")

    async def by_path(self, path: str) -> Category:
        """'rings/daily-wear' -> that category."""
        rows, current = await self.repo.all(Category.is_active), None
        for slug in path.split("/"):
            parent = current.id if current else None
            current = next((c for c in rows if c.slug == slug and c.parent_id == parent), None)
            if current is None:
                raise not_found("Category")
        return current

    async def chain(self, id_: uuid.UUID) -> list[Category]:
        """From the main category down to this one."""
        rows, out = {c.id: c for c in await self.repo.all()}, []
        while id_:
            out.insert(0, rows[id_])
            id_ = rows[id_].parent_id
        return out
