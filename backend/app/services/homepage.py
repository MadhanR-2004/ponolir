import uuid
from typing import Any

from fastapi.exceptions import RequestValidationError
from pydantic import TypeAdapter, ValidationError

from app.core.errors import ApiError
from app.core.storage import require_images
from app.crud.content import SectionRepository
from app.crud.products import ProductQuery
from app.db.session import DB
from app.models.content import HomepageSection
from app.models.enums import SectionType
from app.schemas.homepage import CONTENT, HomeSection, SectionIn, SectionPatch, SectionTry
from app.schemas.products import CategoryNode
from app.services.categories import CategoryService
from app.services.collections import CollectionService
from app.services.products import ProductService

adapter = TypeAdapter(HomeSection)


def image_keys(value: Any) -> set[str]:
    """Every photo used anywhere inside a section."""
    if isinstance(value, dict):
        own = {value["key"]} if isinstance(value.get("key"), str) else set()
        return own.union(*(image_keys(v) for v in value.values()))
    return set().union(*(image_keys(v) for v in value)) if isinstance(value, list) else set()


def flat(nodes: list[CategoryNode]) -> dict[uuid.UUID, CategoryNode]:
    out = {}
    for n in nodes:
        out |= {n.id: n} | flat(n.children)
    return out


class HomepageService:
    """Builds the homepage from the sections the admin arranged, and lets the admin arrange them."""

    def __init__(self, db: DB):
        self.db, self.repo = db, SectionRepository(db)
        self.products, self.categories, self.collections = (
            ProductService(db),
            CategoryService(db),
            CollectionService(db),
        )

    async def build(self, preview: bool = False) -> list[HomeSection]:
        rows = [(r, (preview and r.draft_content) or r.content) for r in await self.repo.all(HomepageSection.is_active)]
        # a section without content is new, and not published yet
        found = [await self._fill(r.id, r.type, content) for r, content in rows if content]
        return [s for s in found if s]

    async def _fill(self, id_: uuid.UUID, type_: SectionType, content: dict) -> HomeSection | None:
        """Adds the pieces or categories a section shows. None when it would be an empty shelf."""
        section = {"id": id_, "type": type_, "content": CONTENT[type_].model_validate(content)}
        c = section["content"]
        if type_ == SectionType.category_grid:
            # like the menu, only categories that have something to show
            nodes = {i: n for i, n in flat(await self.categories.tree()).items() if n.product_count}
            section["categories"] = [nodes[i] for i in c.category_ids if i in nodes]
            if not section["categories"]:
                return None
        if type_ in (SectionType.product_rail, SectionType.offers):
            query = ProductQuery(limit=c.limit)
            if type_ == SectionType.offers:
                query.on_offer = True
            elif c.collection_id is None:
                query.new_arrivals, query.sort = True, "new_arrivals"
            else:
                collection = await self.collections.repo.get(c.collection_id)
                if collection is None or not collection.is_active:
                    return None
                query.collection_id, query.sort = collection.id, "collection"
            section["products"], _ = await self.products.cards(query)
            if not section["products"]:
                return None
        return adapter.validate_python(section)

    async def try_out(self, data: SectionTry) -> HomeSection | None:
        """Shows what is typed now, without saving it."""
        return await self._fill(uuid.uuid4(), data.type, await self._check(data.type, data.content))

    async def _check(self, type_: SectionType, content: dict, known: set[str] = frozenset()) -> dict:
        try:
            clean = (
                CONTENT[type_]
                .model_validate(content)
                .model_dump(mode="json", by_alias=True, exclude_none=True, exclude_computed_fields=True)
            )
        except ValidationError as e:
            raise RequestValidationError([x | {"loc": ("body", "content", *x["loc"])} for x in e.errors()]) from e
        await require_images(image_keys(clean) - known)
        if clean.get("collectionId") and not await self.collections.repo.get(uuid.UUID(clean["collectionId"])):
            raise ApiError(400, "This collection was removed. Choose another one", "content.collectionId")
        if "categoryIds" in clean:  # a removed category cannot be unticked, so it leaves the list by itself
            there = {str(c.id) for c in await self.categories.rows()}
            clean["categoryIds"] = [i for i in clean["categoryIds"] if i in there]
            if not clean["categoryIds"]:
                raise ApiError(400, "Choose at least one category", "content.categoryIds")
        return clean

    async def sections(self):
        return await self.repo.all()

    async def create(self, data: SectionIn) -> HomepageSection:
        """A new section starts as a draft: visitors see it only after it is published."""
        content = await self._check(data.type, data.content)
        row = await self.repo.add(**data.model_dump(exclude={"content"}), content={}, draft_content=content)
        await self.db.commit()
        return row

    async def update(self, id_: uuid.UUID, data: SectionPatch) -> HomepageSection:
        row = await self.repo.must_get(id_, "Section")
        values = data.model_dump(exclude_unset=True, exclude={"content"})
        if data.content is not None:
            known = image_keys(row.content) | image_keys(row.draft_content or {})
            values["draft_content"] = await self._check(row.type, data.content, known)
        await self.repo.change(row, values)
        await self.db.commit()
        return row

    async def publish(self, id_: uuid.UUID) -> HomepageSection:
        row = await self.repo.must_get(id_, "Section")
        if row.draft_content is None:
            raise ApiError(409, "There are no changes to publish")
        await self.repo.change(row, {"content": row.draft_content, "draft_content": None})
        await self.db.commit()
        return row

    async def discard(self, id_: uuid.UUID) -> HomepageSection:
        row = await self.repo.must_get(id_, "Section")
        if not row.content:
            raise ApiError(409, "This section was never published. Delete it instead")
        await self.repo.change(row, {"draft_content": None})
        await self.db.commit()
        return row

    async def reorder(self, ids: list[uuid.UUID]):
        rows = {r.id: r for r in await self.repo.all()}
        if set(ids) != set(rows) or len(ids) != len(rows):
            raise ApiError(400, "Send every section once", "ids")
        for n, id_ in enumerate(ids):
            rows[id_].sort_order = (n + 1) * 10
        await self.db.commit()
        return await self.repo.all()

    async def delete(self, id_: uuid.UUID) -> None:
        await self.repo.remove(await self.repo.must_get(id_, "Section"))
        await self.db.commit()
