"""Orders: placing, showing, and moving them along. Money is in payments.py.

Pieces are taken out of stock when the order is placed, and put back if it is cancelled or not paid in time."""

import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import BackgroundTasks

from app.core.config import get_settings
from app.core.email import send_later
from app.core.errors import ApiError, not_found
from app.core.ratelimit import limit
from app.core.security import utcnow
from app.crud.content import SettingRepository
from app.crud.orders import (
    CartRepository,
    OrderRepository,
    PaymentRepository,
    RefundRepository,
)
from app.db.session import DB
from app.models.enums import OrderStatus, PaymentStatus
from app.models.orders import CartItem, Order, OrderItem
from app.models.products import Product
from app.models.users import User
from app.schemas.base import image
from app.schemas.orders import (
    EventRow,
    OrderAdminOut,
    OrderIn,
    OrderItemOut,
    OrderOut,
    OrderRow,
    OrderStep,
    PaymentRow,
    RefundOut,
    RefundRow,
)
from app.services import order_emails
from app.services.cart import AddressService, CartService, option, tax_inside

S = OrderStatus
NEXT = {S.confirmed: S.packed, S.packed: S.shipped, S.shipped: S.delivered}
CAN_CANCEL = {S.pending_payment, S.confirmed, S.packed}  # once it has left the shop it cannot be cancelled
SHIP = ("name", "phone", "line1", "line2", "city", "state", "pincode")
INDIA = ZoneInfo("Asia/Kolkata")


def take(p: Product, size: str | None, quantity: int) -> bool:
    """Takes pieces out of stock (or puts them back, with a number below zero). False when there are not enough."""
    chosen = option(p, size)
    if chosen is None or chosen["quantity"] < quantity:
        return False
    if p.sizes:
        p.sizes = [s | {"quantity": s["quantity"] - quantity} if s["size"] == size else s for s in p.sizes]
    p.quantity -= quantity
    return True


class OrderService:
    def __init__(self, db: DB, tasks: BackgroundTasks):
        self.db, self.tasks, self.repo = db, tasks, OrderRepository(db)
        self.payments, self.refunds = PaymentRepository(db), RefundRepository(db)
        self.cart, self.bag, self.addresses = CartService(db), CartRepository(db), AddressService(db)
        self.setting = SettingRepository(db)

    # ---- steps shared by the customer, the admin and the payment service. The caller holds the lock and commits.
    async def give_back(self, order: Order) -> None:
        items = (await self.repo.items([order.id]))[order.id]
        products = await self.repo.lock_products(i.product_id for i in items)
        for i in items:
            take(products[i.product_id], i.size, -i.quantity)  # nothing happens when the size was removed since
        await self.db.flush()

    async def take_again(self, order: Order) -> bool:
        """For a payment that arrives after the order was given up: all pieces, or none."""
        items = (await self.repo.items([order.id]))[order.id]
        products = await self.repo.lock_products(i.product_id for i in items)
        for i in items:
            chosen = option(products[i.product_id], i.size)
            if chosen is None or chosen["quantity"] < i.quantity:
                return False
        for i in items:
            take(products[i.product_id], i.size, i.quantity)
        await self.db.flush()
        return True

    async def cancel(self, order: Order, note: str, by: uuid.UUID | None = None, *, expired: bool = False) -> None:
        await self.repo.change(order, {"status": S.cancelled, "expires_at": order.expires_at if expired else None})
        await self.give_back(order)
        await self.repo.note(order, note, by)

    async def confirm(self, order: Order) -> None:
        number = order.invoice_number or await self.repo.next_invoice_number(datetime.now(INDIA))
        await self.repo.change(order, {"status": S.confirmed, "expires_at": None, "invoice_number": number})
        await self.repo.note(order, "Payment received")
        items = (await self.repo.items([order.id]))[order.id]
        await self.bag.drop(order.user_id, items)
        self.email(order, order_emails.confirmed(order, items))

    def email(self, order: Order, message: tuple[str, str, str]) -> None:
        if order.email:
            self.tasks.add_task(send_later, order.email, *message)

    # ---- the customer
    async def place(self, me: User, data: OrderIn) -> OrderOut:
        await limit("order", str(me.id), 30, 3600)
        await self.repo.lock_buyer(me.id)  # a double click waits here, and then finds the first order
        if same := await self.repo.by_request(data.request_key):
            if same.user_id != me.id:
                raise ApiError(409, "Please open the checkout again")
            return await self.show(same)
        address = await self.addresses.mine(me, data.address_id)

        old = [await self.repo.lock(o.id) for o in await self.repo.unpaid_of(me.id)]
        old = [o for o in old if o.status == S.pending_payment]
        wanted = await self.bag.all(CartItem.user_id == me.id)
        if not wanted:
            raise ApiError(409, "Your bag is empty", code="BAG_CHANGED")
        old_items = [i for items in (await self.repo.items(o.id for o in old)).values() for i in items]
        products = await self.repo.lock_products(i.product_id for i in [*wanted, *old_items])
        for o in old:  # someone who starts again does not have to compete with their own unpaid order
            await self.cancel(o, "A new order was started", me.id)

        shown = await self.cart.priced(wanted, products, {}, address)
        if wrong := next((x for x in shown.items if x.problem), None):
            raise ApiError(409, f"{wrong.name}: {wrong.problem}", code="BAG_CHANGED")
        if shown.total_paise != data.total_paise:
            raise ApiError(409, "A price has changed. Please look at your bag again", code="BAG_CHANGED")

        s = await self.setting.must_get(1)
        order = await self.repo.add(
            user_id=me.id,
            request_key=data.request_key,
            expires_at=utcnow() + timedelta(minutes=get_settings().unpaid_order_minutes),
            subtotal_paise=shown.subtotal_paise,
            shipping_paise=shown.shipping_paise,
            total_paise=shown.total_paise,
            tax_paise=tax_inside(shown.total_paise, s.gst_rate),
            email=data.email or me.email,
            **{
                f"ship_{f}": getattr(address, f)
                for f in ("name", "phone", "line1", "line2", "city", "state", "pincode")
            },
        )
        for n, x in enumerate(shown.items):
            take(products[x.product_id], x.size, x.quantity)
            self.db.add(
                OrderItem(
                    order_id=order.id,
                    product_id=x.product_id,
                    name=x.name,
                    size=x.size,
                    image_key=x.image.key if x.image else None,
                    price_paise=x.price_paise,
                    quantity=x.quantity,
                    gst_rate=s.gst_rate,
                    hsn_code=s.hsn_code,
                    sort_order=n,
                )
            )
        await self.repo.note(order, None, me.id)
        await self.db.commit()
        return await self.show(order)

    async def mine(self, me: User, number: str) -> Order:
        order = await self.repo.by_number(me.id, number)
        if order is None:
            raise not_found("Order")
        return order

    async def cancel_mine(self, me: User, number: str) -> OrderOut:
        order = await self.repo.lock((await self.mine(me, number)).id)
        if order.status != S.pending_payment:
            raise ApiError(409, "This order is already paid or closed. Please contact us to change it")
        await self.cancel(order, "Cancelled by the customer", me.id)
        await self.db.commit()
        return await self.show(order)

    # ---- showing
    async def _rows(self, orders) -> list[dict]:
        items = await self.repo.items(o.id for o in orders)
        slugs = await self.repo.slugs({i.product_id for found in items.values() for i in found})
        return [
            {f: getattr(o, f) for f in OrderRow.model_fields if f != "items"}
            | {
                "items": [
                    OrderItemOut(
                        product_id=i.product_id,
                        slug=slugs.get(i.product_id),
                        name=i.name,
                        size=i.size,
                        image=image(i.image_key, i.name),
                        price_paise=i.price_paise,
                        quantity=i.quantity,
                    )
                    for i in items[o.id]
                ]
            }
            for o in orders
        ]

    async def page(self, offset: int, limit_: int, *where) -> tuple[list[OrderRow], int]:
        orders, total = await self.repo.page(offset, limit_, *where)
        return [OrderRow(**r) for r in await self._rows(orders)], total

    async def _all(self, order: Order) -> dict:
        payments, events = await self.payments.of(order.id), await self.repo.events(order.id)
        paid = next((p for p in payments if p.status == PaymentStatus.captured), None)
        plain = {f: getattr(order, f) for f in OrderOut.model_fields if hasattr(order, f)}
        return (
            plain
            | (await self._rows([order]))[0]
            | {
                "payment_method": paid.method if paid else None,
                "payment_error": None if paid else next((p.error for p in payments if p.error), None),
                "payments": payments,
                "events": events,
                "refunds": await self.refunds.of(order.id),
            }
        )

    async def show(self, order: Order) -> OrderOut:
        data = await self._all(order)
        data["refunds"] = [RefundOut.model_validate(r) for r in data["refunds"]]
        steps, last = [], None
        for e, _ in data.pop("events"):
            if e.status != last:
                steps.append(OrderStep(status=e.status, created_at=e.created_at))
            last = e.status
        return OrderOut(**{k: v for k, v in data.items() if k != "payments"}, steps=steps)


class OrderAdminService(OrderService):
    """What an admin can do with orders."""

    async def search(self, status: OrderStatus | None, q: str | None, offset: int, limit_: int):
        return await self.page(offset, limit_, *self.repo.matching(status, q))

    async def counts(self) -> dict[OrderStatus, int]:
        """How many orders are in each step, also when there are none."""
        return dict.fromkeys(OrderStatus, 0) | await self.repo.counts()

    async def detail(self, id_: uuid.UUID) -> OrderAdminOut:
        order = await self.repo.must_get(id_, "Order")
        data = await self._all(order)
        paid = next((p for p in data["payments"] if p.status == PaymentStatus.captured), None)
        events = [
            EventRow(status=e.status, created_at=e.created_at, note=e.note, by=by) for e, by in data.pop("events")
        ]
        return OrderAdminOut(
            **data
            | {
                "payments": [PaymentRow.model_validate(p) for p in data["payments"]],
                "refunds": [RefundRow.model_validate(r) for r in data["refunds"]],
            },
            steps=[],
            events=events,
            user_id=order.user_id,
            admin_note=order.admin_note,
            next=NEXT.get(order.status),
            can_cancel=order.status in CAN_CANCEL,
            refundable_paise=paid.amount_paise - await self.refunds.given(paid.id) if paid else 0,
        )

    async def update(self, me: User, id_: uuid.UUID, values: dict) -> OrderAdminOut:
        await self.repo.must_get(id_, "Order")
        order, status = await self.repo.lock(id_), values.get("status")
        if "status" in values and status != order.status and NEXT.get(order.status) != status:
            raise ApiError(409, "This order has moved on, or a step was left out. Open it again", "status")
        moved = "status" in values and status != order.status
        after = {f: values.get(f, getattr(order, f)) for f in ("status", "courier")}
        if after["status"] in (S.shipped, S.delivered) and not after["courier"]:
            raise ApiError(400, "Write which courier has the parcel", "courier")
        await self.repo.change(order, values)
        if moved:
            note = " ".join(x for x in (order.courier, order.tracking_number) if x) if status == S.shipped else None
            await self.repo.note(order, note, me.id)
            if status == S.shipped:
                self.email(order, order_emails.shipped(order, (await self.repo.items([order.id]))[order.id]))
        await self.db.commit()
        return await self.detail(id_)
