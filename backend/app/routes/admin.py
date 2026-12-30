"""Everything only an admin can do. The whole router is protected in one place."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.core import storage
from app.models.enums import EnquiryStatus, OrderStatus, PublishStatus, UserRole
from app.routes.deps import Admin, current_admin
from app.schemas import content, enquiries, homepage, orders, products, uploads, users
from app.schemas.base import Ids, Page, Paging
from app.services.categories import CategoryService
from app.services.collections import CollectionService
from app.services.enquiries import EnquiryService
from app.services.homepage import HomepageService
from app.services.orders import OrderAdminService
from app.services.payments import PaymentService
from app.services.products import ProductService
from app.services.site import PageService, SiteService
from app.services.users import UserAdminService

router = APIRouter(prefix="/admin", dependencies=[Depends(current_admin)])
Pages = Annotated[Paging, Depends()]


def crud(path: str, tag: str, service, create, update, out) -> None:
    """The four usual routes for a simple table: list, add, edit and remove."""
    Service = Annotated[service, Depends()]

    @router.get(f"/{path}", response_model=list[out], tags=[tag], name=f"list_{path}")
    async def list_(s: Service):
        return await s.rows()

    @router.post(f"/{path}", response_model=out, status_code=201, tags=[tag], name=f"add_{path}")
    async def add(data: create, s: Service):
        return await s.create(data)

    @router.patch(f"/{path}/{{id}}", response_model=out, tags=[tag], name=f"edit_{path}")
    async def edit(id: uuid.UUID, data: update, s: Service):
        return await s.update(id, data)

    @router.delete(f"/{path}/{{id}}", status_code=204, tags=[tag], name=f"delete_{path}")
    async def delete(id: uuid.UUID, s: Service) -> None:
        await s.delete(id)


# ---- photos
@router.post("/uploads", status_code=201, tags=["Admin: photos"])
async def start_upload(data: uploads.UploadIn) -> uploads.UploadOut:
    """Gives an address to PUT the photo to, straight from the browser. Then save the key on a product,
    category, collection or homepage section. The photo is checked at that moment."""
    key = storage.new_key(data.mime_type)
    url = await storage.upload_url(key, data.mime_type, data.size_bytes)
    return uploads.UploadOut(key=key, url=url, headers={"Content-Type": data.mime_type})


# ---- products
Products = Annotated[ProductService, Depends()]
P = ["Admin: products"]


@router.get("/products", tags=P)
async def list_products(
    p: Pages,
    s: Products,
    q: Annotated[str | None, Query(max_length=80, pattern=r"^[^\x00]*$")] = None,
    status: PublishStatus | None = None,
    category_id: Annotated[uuid.UUID | None, Query(alias="categoryId")] = None,
) -> Page[products.ProductRow]:
    items, total = await s.rows(q, status, category_id, p.offset, p.limit)
    return Page[products.ProductRow](items=items, total=total, page=p.page, limit=p.limit)


@router.post("/products", status_code=201, tags=P)
async def add_product(data: products.ProductIn, s: Products) -> products.ProductAdminOut:
    return await s.create(data)


@router.get("/products/{id}", tags=P)
async def get_product(id: uuid.UUID, s: Products) -> products.ProductAdminOut:
    return await s.get(id)


@router.patch("/products/{id}", tags=P)
async def edit_product(id: uuid.UUID, data: products.ProductPatch, s: Products) -> products.ProductAdminOut:
    """Send only what changed. Sizes and images are replaced as a whole list."""
    return await s.update(id, data)


@router.delete("/products/{id}", status_code=204, tags=P)
async def archive_product(id: uuid.UUID, s: Products) -> None:
    """Archives the product. It is never really deleted."""
    await s.archive(id)


crud(
    "categories",
    "Admin: categories",
    CategoryService,
    products.CategoryIn,
    products.CategoryPatch,
    products.CategoryOut,
)

# ---- collections
Collections = Annotated[CollectionService, Depends()]
C = "Admin: collections"
crud("collections", C, CollectionService, products.CollectionIn, products.CollectionPatch, products.CollectionOut)


@router.get("/collections/{id}/products", tags=[C])
async def collection_products(id: uuid.UUID, s: Collections) -> list[products.ProductRow]:
    return await s.products(id)


@router.put("/collections/{id}/products", tags=[C])
async def set_collection_products(id: uuid.UUID, data: Ids, s: Collections) -> list[uuid.UUID]:
    """The products of the collection, in the order they are shown."""
    return await s.set_products(id, data.ids)


# ---- new arrivals
@router.get("/new-arrivals", tags=[C])
async def new_arrivals(s: Annotated[ProductService, Depends()]) -> list[products.ProductRow]:
    return await s.new_arrivals()


@router.put("/new-arrivals", tags=[C])
async def set_new_arrivals(data: Ids, s: Annotated[ProductService, Depends()]) -> list[uuid.UUID]:
    """The pieces shown under New arrivals, in this order. Every other piece leaves it."""
    return await s.set_new_arrivals(data.ids)


# ---- homepage
Home = Annotated[HomepageService, Depends()]
H = ["Admin: homepage"]


@router.get("/homepage", response_model=list[homepage.SectionOut], tags=H)
async def sections(s: Home):
    return await s.sections()


@router.get("/homepage/preview", tags=H)
async def preview(s: Home) -> list[homepage.HomeSection]:
    """The homepage as it will look once every draft is published."""
    return await s.build(preview=True)


@router.post("/homepage/try", tags=H)
async def try_section(data: homepage.SectionTry, s: Home) -> homepage.HomeSection | None:
    """One section as visitors would see it, without saving. Empty when it has nothing to show."""
    return await s.try_out(data)


@router.post("/homepage", response_model=homepage.SectionOut, status_code=201, tags=H)
async def add_section(data: homepage.SectionIn, s: Home):
    return await s.create(data)


@router.put("/homepage/order", response_model=list[homepage.SectionOut], tags=H)
async def order_sections(data: Ids, s: Home):
    return await s.reorder(data.ids)


@router.patch("/homepage/{id}", response_model=homepage.SectionOut, tags=H)
async def edit_section(id: uuid.UUID, data: homepage.SectionPatch, s: Home):
    return await s.update(id, data)


@router.post("/homepage/{id}/publish", response_model=homepage.SectionOut, tags=H)
async def publish_section(id: uuid.UUID, s: Home):
    return await s.publish(id)


@router.post("/homepage/{id}/discard", response_model=homepage.SectionOut, tags=H)
async def discard_section(id: uuid.UUID, s: Home):
    return await s.discard(id)


@router.delete("/homepage/{id}", status_code=204, tags=H)
async def delete_section(id: uuid.UUID, s: Home) -> None:
    await s.delete(id)


# ---- pages and settings
W = "Admin: pages and settings"
crud("pages", W, PageService, content.PageIn, content.PagePatch, content.PageOut)
Site = Annotated[SiteService, Depends()]


@router.get("/settings", response_model=content.SettingsOut, tags=[W])
async def settings(s: Site):
    return await s.settings()


@router.patch("/settings", response_model=content.SettingsOut, tags=[W])
async def edit_settings(data: content.SettingsPatch, s: Site):
    return await s.update(data)


# ---- orders
Orders = Annotated[OrderAdminService, Depends()]
Payments = Annotated[PaymentService, Depends()]
O = ["Admin: orders"]  # noqa: E741


@router.get("/orders", tags=O)
async def list_orders(
    p: Pages,
    s: Orders,
    status: OrderStatus | None = None,
    q: Annotated[
        str | None, Query(max_length=80, pattern=r"^[^\x00]*$", description="Number, name, phone, email")
    ] = None,
) -> Page[orders.OrderRow]:
    items, total = await s.search(status, q, p.offset, p.limit)
    return Page[orders.OrderRow](items=items, total=total, page=p.page, limit=p.limit)


@router.get("/orders/counts", tags=O)
async def order_counts(s: Orders) -> dict[OrderStatus, int]:
    return await s.counts()


@router.get("/orders/{id}", tags=O)
async def get_order(id: uuid.UUID, s: Orders) -> orders.OrderAdminOut:
    return await s.detail(id)


@router.patch("/orders/{id}", tags=O)
async def edit_order(id: uuid.UUID, data: orders.OrderPatch, me: Admin, s: Orders) -> orders.OrderAdminOut:
    """Moves an order to its next step, or changes the courier details and the private note."""
    return await s.update(me, id, data.model_dump(exclude_unset=True))


@router.post("/orders/{id}/cancel", tags=O)
async def cancel_order(id: uuid.UUID, data: orders.CancelIn, me: Admin, s: Payments) -> orders.OrderAdminOut:
    """Puts the pieces back in stock and returns the money. Only before the order is sent."""
    return await s.cancel(me, id, data.reason)


@router.post("/orders/{id}/refund", tags=O)
async def refund_order(id: uuid.UUID, data: orders.RefundIn, me: Admin, s: Payments) -> orders.OrderAdminOut:
    """Returns part or all of the money, without changing the order."""
    return await s.refund(me, id, data.amount_paise, data.reason)


# ---- people
Users = Annotated[UserAdminService, Depends()]
U = ["Admin: people"]


@router.get("/users", response_model=Page[users.UserRow], tags=U)
async def list_users(p: Pages, s: Users, role: UserRole | None = None):
    items, total = await s.page(role, p.offset, p.limit)
    return {"items": items, "total": total, "page": p.page, "limit": p.limit}


@router.post("/users", response_model=users.UserRow, status_code=201, tags=U)
async def add_admin(data: users.AdminIn, s: Users):
    return await s.create_admin(data)


@router.patch("/users/{id}", response_model=users.UserRow, tags=U)
async def edit_user(id: uuid.UUID, data: users.UserPatch, me: Admin, s: Users):
    return await s.update(me, id, data)


# ---- enquiries and newsletter
Enquiries = Annotated[EnquiryService, Depends()]
E = ["Admin: enquiries"]


@router.get("/enquiries", response_model=Page[enquiries.EnquiryOut], tags=E)
async def list_enquiries(p: Pages, s: Enquiries, status: EnquiryStatus | None = None):
    items, total = await s.page(status, p.offset, p.limit)
    return {"items": items, "total": total, "page": p.page, "limit": p.limit}


@router.patch("/enquiries/{id}", response_model=enquiries.EnquiryOut, tags=E)
async def edit_enquiry(id: uuid.UUID, data: enquiries.EnquiryPatch, s: Enquiries):
    return await s.set_status(id, data.status)


@router.get("/newsletter", response_model=Page[enquiries.SubscriberOut], tags=E)
async def subscribers(p: Pages, s: Enquiries):
    items, total = await s.letters.page(p.offset, p.limit)
    return {"items": items, "total": total, "page": p.page, "limit": p.limit}
