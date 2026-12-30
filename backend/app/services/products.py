"""Product rules: what shoppers see, and how the admin adds and edits products."""

import uuid
from datetime import UTC, datetime

from app.core.errors import ApiError, not_found
from app.core.storage import require_images
from app.crud.products import ProductQuery, ProductRepository
from app.db.session import DB
from app.models.enums import PublishStatus
from app.models.products import Product, ProductImage
from app.schemas.base import image
from app.schemas.products import (
    Crumb,
    ProductAdminOut,
    ProductCard,
    ProductDetail,
    ProductImageOut,
    ProductIn,
    ProductPatch,
    ProductRow,
    SizeOut,
)
from app.services.base import merged
from app.services.categories import CategoryService


def percent_off(price: int | None, before: int | None) -> int | None:
    return round((before - price) * 100 / before) if price and before and price < before else None


def price_now(p: Product, size: dict) -> tuple[int | None, int | None]:
    """The price today and the price before the offer. A size can have its own price; a piece without sizes has {}."""
    own = size.get("price_paise")
    before, sale = (own, size.get("sale_price_paise")) if own else (p.price_paise, p.sale_price_paise)
    offer_on = p.sale_ends_at is None or p.sale_ends_at > datetime.now(UTC)
    return (sale if sale and offer_on else before), before


def image_out(i: ProductImage) -> ProductImageOut:
    return ProductImageOut(
        key=i.image_key, alt=i.image_alt, role=i.role, caption=i.caption, aspect_ratio=i.aspect_ratio
    )


class ProductService:
    def __init__(self, db: DB):
        self.db, self.repo, self.categories = db, ProductRepository(db), CategoryService(db)

    # ---- the website
    async def cards(self, query: ProductQuery) -> tuple[list[ProductCard], int]:
        rows, total = await self.repo.cards(query)
        return [
            ProductCard(
                **r,
                image=image(r["image_key"], r["image_alt"]),
                offer_percent=percent_off(r["price_paise"], r["list_price_paise"]),
            )
            for r in rows
        ], total

    async def search(self, category: str | None, query: ProductQuery) -> tuple[list[ProductCard], int]:
        if category:
            query.category_id = (await self.categories.by_path(category)).id
        return await self.cards(query)

    @staticmethod
    def sizes(p: Product) -> list[SizeOut]:
        out = []
        for s in p.sizes:
            now, before = price_now(p, s)
            out.append(
                SizeOut(
                    size=s["size"],
                    available=s["quantity"] > 0,
                    price_paise=now,
                    list_price_paise=before,
                    offer_percent=percent_off(now, before),
                )
            )
        return out

    async def detail(self, slug: str) -> ProductDetail:
        p = await self.repo.published(slug)
        if p is None:
            raise not_found("Product")
        (card,), _ = await self.cards(ProductQuery(ids=[p.id], limit=1))
        chain = await self.categories.chain(p.category_id)
        related, _ = await self.cards(ProductQuery(category_id=chain[0].id, exclude=p.id, limit=4))
        return ProductDetail(
            **card.model_dump(exclude={"image"}),
            image=card.image,
            short_description=p.short_description,
            description=p.description,
            care_notes=p.care_notes,
            available=p.quantity > 0,
            sizes=self.sizes(p),
            images=[image_out(i) for i in await self.repo.images(p.id)],
            breadcrumb=[Crumb(name=c.name, path="/".join(x.slug for x in chain[: n + 1])) for n, c in enumerate(chain)],
            related=related,
        )

    # ---- the admin
    async def rows(self, q, status, category_id, offset: int, limit: int) -> tuple[list[ProductRow], int]:
        rows, total = await self.repo.admin_rows(q, status, category_id, offset, limit)
        return [ProductRow(**r, image=image(r["image_key"], r["image_alt"])) for r in rows], total

    async def rows_for(self, ids: list[uuid.UUID]) -> list[ProductRow]:
        """These products, in the order given."""
        rows, _ = await self.repo.admin_rows(ids=ids)
        found = {r["id"]: ProductRow(**r, image=image(r["image_key"], r["image_alt"])) for r in rows}
        return [found[i] for i in ids if i in found]

    async def new_arrivals(self) -> list[ProductRow]:
        return await self.rows_for(await self.repo.new_arrival_ids())

    async def set_new_arrivals(self, ids: list[uuid.UUID]) -> list[uuid.UUID]:
        ids = await self.existing(ids)
        await self.repo.set_new_arrivals(ids)
        await self.db.commit()
        return ids

    async def existing(self, ids: list[uuid.UUID]) -> list[uuid.UUID]:
        """The same products once each, in the same order. Refused when one does not exist."""
        ids = list(dict.fromkeys(ids))
        if len(await self.repo.all(Product.id.in_(ids))) != len(ids):
            raise ApiError(400, "Choose products that exist", "ids")
        return ids

    async def _out(self, p: Product) -> ProductAdminOut:
        fields = {f: getattr(p, f) for f in ProductAdminOut.model_fields if f != "images"}
        return ProductAdminOut(**fields, images=[image_out(i) for i in await self.repo.images(p.id)])

    async def get(self, id_: uuid.UUID) -> ProductAdminOut:
        return await self._out(await self.repo.must_get(id_, "Product"))

    async def create(self, data: ProductIn) -> ProductAdminOut:
        """The product and its photos are saved together, or not at all."""
        await self.categories.get(data.category_id)
        await require_images(i.key for i in data.images)
        values = data.model_dump(exclude={"images"})
        p = await self.repo.add(**values, slug=await self.repo.free_slug(data.name))
        await self.repo.set_images(p.id, [i.model_dump() for i in data.images])
        await self.db.commit()
        return await self._out(p)

    async def update(self, id_: uuid.UUID, patch: ProductPatch) -> ProductAdminOut:
        """The web address stays the same when the name changes, so shared links keep working."""
        p = await self.repo.must_get(id_, "Product")
        await self.db.refresh(p, with_for_update=True)  # two admins saving at once: one after the other
        seen = patch.stock_seen
        patch.model_fields_set.discard("stock_seen")
        if seen not in (None, p.quantity) and {"sizes", "quantity"} & patch.model_fields_set:
            raise ApiError(409, "The stock changed while this page was open, perhaps by a sale. Open the product again")
        old_images = [image_out(i).model_dump(exclude={"url"}) for i in await self.repo.images(id_)]
        current = {f: getattr(p, f) for f in ProductIn.model_fields if f != "images"} | {"images": old_images}
        data = merged(ProductIn, current, patch)
        changed = patch.model_fields_set
        if "category_id" in changed:
            await self.categories.get(data.category_id)
        if "images" in changed:
            await require_images({i.key for i in data.images} - {i["key"] for i in old_images})
            await self.repo.set_images(id_, [i.model_dump() for i in data.images])
        values = data.model_dump(include=changed - {"images"})
        if "sizes" in changed:
            values["quantity"] = data.quantity
        await self.repo.change(p, values)
        await self.db.commit()
        return await self._out(p)

    async def archive(self, id_: uuid.UUID) -> None:
        """Products are archived, never deleted, so old orders still make sense."""
        await self.repo.change(await self.repo.must_get(id_, "Product"), {"status": PublishStatus.archived})
        await self.db.commit()
