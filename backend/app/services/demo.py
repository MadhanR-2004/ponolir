"""Fills an empty development shop with the products and photos from the design, using the admin's own services."""

import json
from datetime import datetime
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import storage
from app.core.config import get_settings
from app.models.content import ContentPage, HomepageSection
from app.models.enums import PublishStatus
from app.models.products import Category, Collection, Product
from app.schemas.content import PagePatch
from app.schemas.homepage import SectionPatch
from app.schemas.products import CategoryPatch, ProductImageIn, ProductIn, SizeIn
from app.services.categories import CategoryService
from app.services.collections import CollectionService
from app.services.homepage import HomepageService
from app.services.products import ProductService
from app.services.site import PageService

FOLDER = Path(__file__).parents[2] / "demo"
FIRST = ["Petal Ring", "Thread Hoop", "Three-bead Chain", "Shalini Jhumka"]


async def load_demo(db: AsyncSession) -> int:
    if get_settings().is_production:
        raise SystemExit("Demo products are for development only")
    if await db.scalar(select(func.count()).select_from(Product)):
        raise SystemExit("This shop already has products, so nothing was added")
    demo = json.loads((FOLDER / "demo.json").read_text(encoding="utf-8"))

    photos = {}
    for name, alt in demo["photos"].items():
        key = storage.new_key("image/jpeg")
        await storage.save(key, "image/jpeg", (FOLDER / "photos" / f"{name}.jpg").read_bytes())
        photos[name] = {"key": key, "alt": alt}

    rows = {c.id: c for c in await db.scalars(select(Category))}
    categories = {(f"{rows[c.parent_id].slug}/" if c.parent_id else "") + c.slug: c.id for c in rows.values()}
    products, saved = ProductService(db), {}
    for p in reversed(demo["products"]):  # the first in the file is added last, so it is the newest
        price = p["price"] * 100 if p["price"] else None
        offer = p["offerPercent"]
        images = [ProductImageIn(**photos[n]) for n in p["photos"]]
        if worn := p.get("worn"):
            images.append(ProductImageIn(**photos[worn["photo"]], role="worn", caption=worn["caption"]))
        made = await products.create(
            ProductIn(
                name=p["name"],
                category_id=categories[p["category"]],
                short_description=p["shortDescription"],
                description=p["description"],
                care_notes=demo["care"],
                status=PublishStatus.published,
                metal=p["metal"],
                purity=p["purity"],
                gross_weight_g="4.200",
                net_weight_g="4.000",
                sizes=[
                    SizeIn(
                        size=s["size"], quantity=s["quantity"], price_paise=s["price"] * 100 if "price" in s else None
                    )
                    for s in p["sizes"]
                ],
                quantity=p["quantity"],
                price_paise=price,
                sale_price_paise=price * (100 - offer) // 100 if offer else None,
                sale_ends_at=datetime.fromisoformat(demo["offerEnds"]) if offer else None,
                is_new_arrival=p["newArrival"],
                occasions=p["occasions"],
                design_code=p["designCode"],
                images=images,
            )
        )
        saved[p["name"]] = made.id

    others = [p["name"] for p in demo["products"] if p["firstTwelve"] and p["name"] not in FIRST]
    twelve = await db.scalar(select(Collection.id).where(Collection.slug == "the-first-twelve"))
    await CollectionService(db).set_products(twelve, [saved[n] for n in FIRST + others])

    for slug, name in demo["categoryPhotos"].items():
        image = {"image_key": photos[name]["key"], "image_alt": photos[name]["alt"]}
        words = {"description": demo["categoryText"][slug]} if slug in demo["categoryText"] else {}
        await CategoryService(db).update(categories[slug], CategoryPatch(**image, **words))

    home = HomepageService(db)
    for section in list(await db.scalars(select(HomepageSection))):
        if extra := demo["homepage"].get(section.name):
            content = dict(section.content)
            if "image" in extra:
                content["image"] = photos[extra["image"]]
            if "images" in extra:
                content["images"] = [photos[n] for n in extra["images"]]
            if "card" in extra:
                content["card"] = extra["card"] | {"image": photos[extra["card"]["image"]]}
            if "tiles" in extra:
                content["tiles"] = [
                    t | {"image": photos[n]} for t, n in zip(content["tiles"], extra["tiles"], strict=True)
                ]
            await home.update(section.id, SectionPatch(content=content))
            await home.publish(section.id)

    for page in list(await db.scalars(select(ContentPage))):
        if body := demo["pages"].get(page.slug):
            await PageService(db).update(page.id, PagePatch(body=body, status=PublishStatus.published))
    return len(saved)
