"""Everything the website reads. No sign-in, and safe for the CDN to keep for a short time."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from app.core.cache import public_cache
from app.core.errors import ApiError
from app.crud.products import ProductQuery
from app.models.enums import Metal, Occasion, Purity
from app.schemas.base import CategoryPath, Page, Slug
from app.schemas.content import PageOut, SiteInfo
from app.schemas.homepage import HomeSection
from app.schemas.products import CategoryNode, CollectionInfo, ProductCard, ProductDetail
from app.services.categories import CategoryService
from app.services.collections import CollectionService, info
from app.services.homepage import HomepageService
from app.services.products import ProductService
from app.services.site import PageService, SiteService

router = APIRouter(tags=["Shop"], dependencies=[Depends(public_cache)])
Collections = Annotated[CollectionService, Depends()]
Price = Annotated[int | None, Query(ge=0, le=10**12, description="In paise")]


@router.get("/site")
async def site(s: Annotated[SiteService, Depends()]) -> SiteInfo:
    return await s.info()


@router.get("/homepage")
async def homepage(s: Annotated[HomepageService, Depends()]) -> list[HomeSection]:
    return await s.build()


@router.get("/pages/{slug}", response_model=PageOut)
async def page(slug: Slug, s: Annotated[PageService, Depends()]):
    return await s.published(slug)


@router.get("/categories")
async def categories(s: Annotated[CategoryService, Depends()]) -> list[CategoryNode]:
    return await s.tree()


@router.get("/collections")
async def collections(s: Collections) -> list[CollectionInfo]:
    return await s.active()


@router.get("/collections/{slug}")
async def collection(slug: Slug, s: Collections) -> CollectionInfo:
    return info(await s.by_slug(slug))


@router.get("/products")
async def products(
    s: Annotated[ProductService, Depends()],
    collections: Collections,
    category: Annotated[CategoryPath | None, Query(description="rings or rings/daily-wear")] = None,
    collection: Annotated[Slug | None, Query()] = None,
    new_arrivals: Annotated[bool, Query(alias="newArrivals")] = False,
    on_offer: Annotated[bool, Query(alias="onOffer")] = False,
    metal: Annotated[list[Metal] | None, Query(max_length=3)] = None,
    purity: Annotated[list[Purity] | None, Query(max_length=4)] = None,
    occasion: Occasion | None = None,
    min_price: Annotated[Price, Query(alias="minPrice")] = None,
    max_price: Annotated[Price, Query(alias="maxPrice")] = None,
    q: Annotated[str | None, Query(min_length=2, max_length=80, pattern=r"^[^\x00]*$")] = None,
    sort: Literal["newest", "price_asc", "price_desc", "relevance"] | None = None,
    page: Annotated[int, Query(ge=1, le=500)] = 1,
    limit: Annotated[int, Query(ge=1, le=48)] = 12,
) -> Page[ProductCard]:
    if min_price is not None and max_price is not None and min_price > max_price:
        raise ApiError(400, "The lowest price is above the highest price", "minPrice")
    if sort == "relevance" and not q:
        raise ApiError(400, "Sorting by relevance needs a search", "sort")
    query = ProductQuery(
        metal=metal or (),
        purity=purity or (),
        occasion=occasion,
        min_price=min_price,
        max_price=max_price,
        q=q,
        new_arrivals=new_arrivals,
        on_offer=on_offer,
        sort=sort or ("relevance" if q else "newest"),
        limit=limit,
        offset=(page - 1) * limit,
    )
    if collection:
        query.collection_id = (await collections.by_slug(collection)).id
        query.sort = sort or ("relevance" if q else "collection")
    items, total = await s.search(category, query)
    return Page[ProductCard](items=items, total=total, page=page, limit=limit)


@router.get("/products/{slug}")
async def product(slug: Slug, s: Annotated[ProductService, Depends()]) -> ProductDetail:
    return await s.detail(slug)
