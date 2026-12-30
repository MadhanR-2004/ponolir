"""Database access for products. Lists use plain SQL, because one query does the work of many."""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass, replace

from sqlalchemy import delete, select, text, update

from app.crud.base import Repository
from app.models.enums import PublishStatus
from app.models.products import Category, Collection, CollectionProduct, Product, ProductImage

IN_CATEGORY = """p.category_id in (with recursive tree as (
  select id from category where id = :category union all select c.id from category c join tree on c.parent_id = tree.id)
  select id from tree)"""


@dataclass
class ProductQuery:
    category_id: uuid.UUID | None = None
    occasion: str | None = None
    min_price: int | None = None
    max_price: int | None = None
    q: str | None = None
    ids: Sequence[uuid.UUID] | None = None
    exclude: uuid.UUID | None = None
    on_offer: bool = False
    new_arrivals: bool = False
    collection_id: uuid.UUID | None = None
    sort: str = "newest"
    limit: int = 12
    offset: int = 0


SORTS = {
    "newest": "p.created_at desc, p.id",
    "price_asc": "pp.price_paise asc nulls last, p.id",
    "price_desc": "pp.price_paise desc nulls last, p.id",
    "collection": "cp.sort_order, p.id",
    "new_arrivals": "p.new_arrival_order, p.created_at desc, p.id",
    "ids": "array_position(cast(:ids as uuid[]), p.id)",
    "relevance": "ts_rank(p.search, websearch_to_tsquery('english', :q)) desc, p.created_at desc, p.id",
}
MAIN_PHOTO = """left join lateral (select i.image_key, i.image_alt from product_image i where i.product_id = p.id
  order by i.role, i.sort_order, i.id limit 1) i on true"""


def contains(value: str) -> str:
    for c in "\\%_":
        value = value.replace(c, "\\" + c)
    return f"%{value}%"


class CategoryRepository(Repository[Category]):
    model = Category
    order_by = (Category.sort_order, Category.name, Category.id)

    async def counts(self) -> dict[uuid.UUID, int]:
        """Published products in each category, without its sub-categories."""
        rows = await self.db.execute(
            text("select category_id, count(*) from product where status = 'published' group by category_id")
        )
        return {r[0]: r[1] for r in rows}


class CollectionRepository(Repository[Collection]):
    model = Collection
    order_by = (Collection.sort_order, Collection.name, Collection.id)

    async def by_slug(self, slug: str) -> Collection | None:
        return await self.db.scalar(select(Collection).where(Collection.slug == slug, Collection.is_active))

    async def first_photos(self) -> dict[uuid.UUID, tuple[str, str | None]]:
        """The main photo of the first published piece in each collection."""
        rows = await self.db.execute(
            text(f"""select distinct on (cp.collection_id) cp.collection_id, i.image_key, i.image_alt
              from collection_product cp join product p on p.id = cp.product_id and p.status = 'published'
              {MAIN_PHOTO} where i.image_key is not null
              order by cp.collection_id, cp.sort_order, p.id""")  # noqa: S608  (no outside values)
        )
        return {r[0]: (r[1], r[2]) for r in rows}

    async def product_ids(self, id_: uuid.UUID) -> list[uuid.UUID]:
        cp = CollectionProduct
        rows = select(cp.product_id).where(cp.collection_id == id_).order_by(cp.sort_order, cp.product_id)
        return list(await self.db.scalars(rows))

    async def set_products(self, id_: uuid.UUID, ids: Sequence[uuid.UUID]) -> None:
        await self.db.execute(delete(CollectionProduct).where(CollectionProduct.collection_id == id_))
        self.db.add_all(CollectionProduct(collection_id=id_, product_id=p, sort_order=n) for n, p in enumerate(ids))
        await self.db.flush()


class ProductRepository(Repository[Product]):
    model = Product
    order_by = (Product.created_at.desc(), Product.id)

    async def cards(self, query: ProductQuery) -> tuple[list[dict], int]:
        where, args = ["p.status = 'published'"], {"limit": query.limit, "offset": query.offset}
        join = ""

        def add(sql: str, **values):
            where.append(sql)
            args.update(values)

        if query.category_id:
            add(IN_CATEGORY, category=query.category_id)
        if query.occasion:
            add("p.occasions @> array[cast(:occasion as occasion)]", occasion=query.occasion)
        if query.min_price is not None:
            add("pp.price_paise >= :min_price", min_price=query.min_price)
        if query.max_price is not None:
            add("pp.price_paise <= :max_price", max_price=query.max_price)
        if query.q:
            # the search index finds whole words; the name match finds part of a word
            add(
                "(p.search @@ websearch_to_tsquery('english', :q) or p.name ilike :like)",
                q=query.q,
                like=contains(query.q),
            )
        if query.ids is not None:
            add("p.id = any(:ids)", ids=list(query.ids))
        if query.exclude:
            add("p.id <> :exclude", exclude=query.exclude)
        if query.on_offer:
            add("pp.on_offer")
        if query.new_arrivals:
            add("p.is_new_arrival")
        if query.collection_id:
            join = "join collection_product cp on cp.product_id = p.id and cp.collection_id = :collection"
            args["collection"] = query.collection_id

        # Every value is a bound parameter; only fixed text from this file is placed in the SQL.
        source = f"from product p {join} join product_price pp on pp.product_id = p.id"
        sql = f"""select p.id, p.name, p.slug, p.is_new_arrival, pp.price_paise, pp.list_price_paise,
              pp.offer_ends_at, pp.has_more_prices, i.image_key, i.image_alt, count(*) over () as total,
              case when jsonb_array_length(p.sizes) = 1 then p.sizes->0->>'size' end as size
            {source} {MAIN_PHOTO} where {" and ".join(where)}
            order by {SORTS[query.sort]} limit :limit offset :offset"""  # noqa: S608
        rows = [dict(r) for r in (await self.db.execute(text(sql), args)).mappings()]
        if rows:
            return rows, rows[0]["total"]
        if query.offset:  # past the last page: the total is still useful
            return [], (await self.cards(replace(query, offset=0, limit=1)))[1]
        return [], 0

    async def new_arrival_ids(self) -> list[uuid.UUID]:
        rows = select(Product.id).where(Product.is_new_arrival, Product.status != PublishStatus.archived)
        return list(await self.db.scalars(rows.order_by(Product.new_arrival_order, *self.order_by)))

    async def set_new_arrivals(self, ids: Sequence[uuid.UUID]) -> None:
        off = update(Product).where(Product.is_new_arrival, Product.id.not_in(ids))
        await self.db.execute(off.values(is_new_arrival=False, new_arrival_order=0))
        for n, id_ in enumerate(ids, 1):
            await self.db.execute(
                update(Product).where(Product.id == id_).values(is_new_arrival=True, new_arrival_order=n)
            )

    async def published(self, slug: str) -> Product | None:
        return await self.db.scalar(
            select(Product).where(Product.slug == slug, Product.status == PublishStatus.published)
        )

    async def images(self, product_id: uuid.UUID) -> Sequence[ProductImage]:
        i = ProductImage
        rows = select(i).where(i.product_id == product_id).order_by(i.role, i.sort_order, i.id)
        return (await self.db.scalars(rows)).all()

    async def set_images(self, product_id: uuid.UUID, images: list[dict]) -> None:
        await self.db.execute(delete(ProductImage).where(ProductImage.product_id == product_id))
        self.db.add_all(
            ProductImage(
                product_id=product_id,
                image_key=i["key"],
                image_alt=i["alt"],
                role=i["role"],
                caption=i["caption"],
                aspect_ratio=i["aspect_ratio"],
                sort_order=n,
            )
            for n, i in enumerate(images)
        )
        await self.db.flush()

    async def admin_rows(
        self,
        q: str | None = None,
        status: str | None = None,
        category_id: uuid.UUID | None = None,
        offset: int = 0,
        limit: int = 200,
        ids: Sequence[uuid.UUID] | None = None,
    ) -> tuple[list[dict], int]:
        where, args = ["true"], {"offset": offset, "limit": limit}
        if status:
            where.append("p.status = cast(:status as publish_status)")
            args["status"] = status
        if q:
            where.append("p.name ilike :like")
            args["like"] = contains(q)
        if category_id:
            where.append(IN_CATEGORY)
            args["category"] = category_id
        if ids is not None:
            where.append("p.id = any(cast(:ids as uuid[]))")
            args["ids"] = list(ids)
        condition = " and ".join(where)
        rows = await self.db.execute(
            text(f"""select p.id, p.name, p.slug, p.status, p.quantity, p.price_paise,
              p.sale_price_paise, p.is_new_arrival, c.name as category, i.image_key, i.image_alt
            from product p join category c on c.id = p.category_id {MAIN_PHOTO} where {condition}
            order by p.created_at desc, p.id offset :offset limit :limit"""),  # noqa: S608
            args,
        )
        total = await self.db.scalar(text(f"select count(*) from product p where {condition}"), args)  # noqa: S608
        return [dict(r) for r in rows.mappings()], total or 0
