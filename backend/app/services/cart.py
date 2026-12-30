"""The shopping bag and the addresses. The browser never sends a price: every amount is worked out here."""

import uuid
from collections.abc import Iterable
from decimal import ROUND_HALF_UP, Decimal
from typing import Protocol

from app.core.errors import ApiError, not_found
from app.crud.content import SettingRepository
from app.crud.orders import MAX_QUANTITY, AddressRepository, CartRepository, OrderRepository
from app.crud.products import ProductRepository
from app.db.session import DB
from app.models.content import SiteSetting
from app.models.enums import IndianState, PublishStatus
from app.models.orders import Address
from app.models.products import Product
from app.models.users import User
from app.schemas.base import image
from app.schemas.orders import AddressIn, AddressPatch, CartIn, CartLine, CartOut
from app.services.products import price_now

MAX_LINES, MAX_ADDRESSES = 50, 20


def option(p: Product, size: str | None) -> dict | None:
    """The size that was chosen, or the piece itself when it has no sizes."""
    if not p.sizes:
        return {"quantity": p.quantity} if size is None else None
    return next((s for s in p.sizes if s["size"] == size), None)


def shipping_for(subtotal: int, s: SiteSetting, state: IndianState | None) -> tuple[int, int]:
    """The least and the most that shipping can cost. Both are the same once the state is known."""
    if not subtotal or (s.free_shipping_above_paise is not None and subtotal >= s.free_shipping_above_paise):
        return 0, 0
    home, other = s.home_shipping_fee_paise, s.shipping_fee_paise
    if home is None:
        return other, other
    if state is None:
        return min(home, other), max(home, other)
    fee = home if state == s.home_state else other
    return fee, fee


def tax_inside(total: int, rate: float) -> int:
    """The GST that is already part of a price."""
    r = Decimal(str(rate))
    return int((total * r / (100 + r)).quantize(Decimal(1), ROUND_HALF_UP))


class Wanted(Protocol):
    product_id: uuid.UUID
    size: str | None
    quantity: int


class CartService:
    def __init__(self, db: DB):
        self.db, self.repo, self.orders = db, CartRepository(db), OrderRepository(db)
        self.products, self.setting = ProductRepository(db), SettingRepository(db)

    async def _photos(self, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, tuple[str | None, str | None]]:
        rows, _ = await self.products.admin_rows(ids=list(ids))
        return {r["id"]: (r["image_key"], r["image_alt"]) for r in rows}

    async def priced(
        self, wanted: list[Wanted], products: dict[uuid.UUID, Product], held: dict, address: Address | None = None
    ) -> CartOut:
        """The bag at today's prices, with a clear reason next to everything that cannot be bought."""
        photos, lines = await self._photos(products), []
        for w in wanted:
            p = products.get(w.product_id)
            if p is None:
                continue
            chosen = option(p, w.size) if p.status == PublishStatus.published else None
            now, before = price_now(p, chosen) if chosen else (None, None)
            most = min(chosen["quantity"] + held.get((p.id, w.size), 0), MAX_QUANTITY) if chosen and now else 0
            if p.status != PublishStatus.published:
                problem = "No longer in the shop"
            elif chosen is None:
                problem = "Choose a size again"
            elif now is None:
                problem = "Price on request"
            elif not most:
                problem = "Sold out"
            else:
                problem = f"Only {most} left" if w.quantity > most else None
            lines.append(
                CartLine(
                    id=getattr(w, "id", None),
                    product_id=p.id,
                    name=p.name,
                    slug=p.slug,
                    size=w.size,
                    image=image(*photos.get(p.id, (None, None))),
                    price_paise=now,
                    list_price_paise=before,
                    quantity=w.quantity,
                    most=most,
                    problem=problem,
                )
            )
        subtotal = sum(x.price_paise * x.quantity for x in lines if not x.problem)
        least, shipping = shipping_for(subtotal, await self.setting.must_get(1), address and address.state)
        return CartOut(
            items=lines,
            subtotal_paise=subtotal,
            shipping_paise=shipping,
            shipping_from_paise=least,
            total_paise=subtotal + shipping,
            address_id=address and address.id,
            ready=bool(lines) and not any(x.problem for x in lines),
        )

    async def _find(self, wanted: list[Wanted]) -> dict[uuid.UUID, Product]:
        return {p.id: p for p in await self.products.all(Product.id.in_({w.product_id for w in wanted}))}

    async def quote(self, data: CartIn) -> CartOut:
        """A visitor's bag. Nothing is saved."""
        return await self.priced(data.items, await self._find(data.items), {})

    async def show(self, me: User, address_id: uuid.UUID | None = None) -> CartOut:
        address = await AddressService(self.db).mine(me, address_id) if address_id else None
        rows = await self.repo.all(self.repo.model.user_id == me.id)
        return await self.priced(rows, await self._find(rows), await self.orders.held(me.id), address)

    async def add(self, me: User, data: CartIn) -> CartOut:
        """One piece from a product page, or the whole bag of a visitor who has just signed in.
        In a whole bag, pieces that can no longer be bought are left out instead of refusing everything."""
        products, held = await self._find(data.items), await self.orders.held(me.id)
        now = await self.priced(data.items, products, held)
        if len(data.items) == 1:
            if not now.items:
                raise not_found("Product")
            if (line := now.items[0]).problem:
                size = products[line.product_id].sizes and option(products[line.product_id], line.size) is None
                raise ApiError(409, "Choose a size" if size else line.problem, "size" if size else "quantity")
        lines = len(await self.repo.all(self.repo.model.user_id == me.id))
        for x in now.items:
            if x.most and lines < MAX_LINES:
                await self.repo.put(me.id, x.product_id, x.size, x.quantity, x.most)
                lines += 1
        await self.db.commit()
        return await self.show(me)

    async def _mine(self, me: User, id_: uuid.UUID):
        row = await self.repo.get(id_)
        if row is None or row.user_id != me.id:
            raise not_found("This piece")
        return row

    async def set_quantity(self, me: User, id_: uuid.UUID, quantity: int) -> CartOut:
        await self.repo.change(await self._mine(me, id_), {"quantity": quantity})
        await self.db.commit()
        return await self.show(me)

    async def remove(self, me: User, id_: uuid.UUID) -> CartOut:
        await self.repo.remove(await self._mine(me, id_))
        await self.db.commit()
        return await self.show(me)


class AddressService:
    def __init__(self, db: DB):
        self.db, self.repo, self.orders = db, AddressRepository(db), OrderRepository(db)

    async def all(self, me: User):
        return await self.repo.all(Address.user_id == me.id)

    async def mine(self, me: User, id_: uuid.UUID) -> Address:
        row = await self.repo.get(id_)
        if row is None or row.user_id != me.id:
            raise not_found("Address")
        return row

    async def create(self, me: User, data: AddressIn) -> Address:
        await self.orders.lock_buyer(me.id)  # so that there is never a second default address
        have = await self.all(me)
        if len(have) >= MAX_ADDRESSES:
            raise ApiError(409, "You have saved the most addresses we can keep. Remove one first")
        values = data.model_dump() | {"is_default": data.is_default or not have}
        if values["is_default"]:
            await self.repo.clear_default(me.id)
        row = await self.repo.add(**values, user_id=me.id)
        await self.db.commit()
        return row

    async def update(self, me: User, id_: uuid.UUID, data: AddressPatch) -> Address:
        await self.orders.lock_buyer(me.id)
        row, values = await self.mine(me, id_), data.model_dump(exclude_unset=True)
        required = {f for f, i in AddressIn.model_fields.items() if i.is_required()} | {"is_default"}
        for f in required & values.keys():
            if values[f] is None:
                raise ApiError(400, "This is required", f)
        if values.get("is_default"):
            await self.repo.clear_default(me.id)
        await self.repo.change(row, values)
        await self.db.commit()
        return row

    async def remove(self, me: User, id_: uuid.UUID) -> None:
        await self.repo.remove(await self.mine(me, id_))
        await self.db.commit()
