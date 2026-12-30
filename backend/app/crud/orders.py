import re
import uuid
from collections.abc import Iterable, Sequence
from datetime import datetime

from sqlalchemy import and_, delete, exists, func, or_, select, text, update
from sqlalchemy.dialects.postgresql import insert

from app.core.payments import RefundNews
from app.core.security import utcnow
from app.crud.base import Repository
from app.crud.products import contains
from app.models.enums import OrderStatus, PaymentStatus, RefundStatus
from app.models.orders import Address, CartItem, Order, OrderEvent, OrderItem, Payment, Refund
from app.models.products import Product
from app.models.users import User

MAX_QUANTITY = 10  # of one piece in one order; the same number is in the database type line_quantity


class AddressRepository(Repository[Address]):
    model = Address
    order_by = (Address.is_default.desc(), Address.created_at.desc(), Address.id)

    async def clear_default(self, user_id: uuid.UUID) -> None:
        await self.db.execute(
            update(Address).where(Address.user_id == user_id, Address.is_default).values(is_default=False)
        )


class CartRepository(Repository[CartItem]):
    model = CartItem
    order_by = (CartItem.created_at, CartItem.id)

    async def put(self, user_id: uuid.UUID, product_id: uuid.UUID, size: str | None, quantity: int, most: int) -> None:
        """Adds to the bag. The same piece in the same size stays one line, never above `most`."""
        new = insert(CartItem).values(user_id=user_id, product_id=product_id, size=size, quantity=min(quantity, most))
        await self.db.execute(
            new.on_conflict_do_update(
                index_elements=[CartItem.user_id, CartItem.product_id, text("coalesce(size, '')")],
                set_={"quantity": func.least(CartItem.quantity + new.excluded.quantity, most)},
            )
        )

    async def drop(self, user_id: uuid.UUID, bought: Iterable[OrderItem]) -> None:
        for i in bought:
            await self.db.execute(
                delete(CartItem).where(
                    CartItem.user_id == user_id,
                    CartItem.product_id == i.product_id,
                    CartItem.size.is_not_distinct_from(i.size),
                )
            )


class OrderRepository(Repository[Order]):
    model = Order
    order_by = (Order.created_at.desc(), Order.id)

    async def lock(self, id_: uuid.UUID) -> Order:
        """Everything that changes an order starts here, so two changes happen one after the other."""
        return await self.db.get_one(Order, id_, with_for_update=True, populate_existing=True)

    async def lock_buyer(self, user_id: uuid.UUID) -> None:
        await self.db.execute(select(User.id).where(User.id == user_id).with_for_update(key_share=True))

    async def lock_products(self, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, Product]:
        """Always in the same order, so two orders for the same pieces cannot block each other."""
        rows = await self.db.scalars(
            select(Product)
            .where(Product.id.in_(set(ids)))
            .order_by(Product.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return {p.id: p for p in rows}

    async def by_request(self, key: uuid.UUID) -> Order | None:
        return await self.db.scalar(select(Order).where(Order.request_key == key))

    async def by_number(self, user_id: uuid.UUID, number: str) -> Order | None:
        return await self.db.scalar(select(Order).where(Order.order_number == number, Order.user_id == user_id))

    async def unpaid_of(self, user_id: uuid.UUID) -> Sequence[Order]:
        return await self.all(Order.user_id == user_id, Order.status == OrderStatus.pending_payment)

    async def overdue(self) -> list[uuid.UUID]:
        o = Order
        rows = select(o.id).where(o.status == OrderStatus.pending_payment, o.expires_at < utcnow())
        return list(await self.db.scalars(rows.order_by(o.expires_at).limit(100)))

    async def items(self, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, list[OrderItem]]:
        ids = list(ids)
        found: dict[uuid.UUID, list[OrderItem]] = {i: [] for i in ids}
        rows = select(OrderItem).where(OrderItem.order_id.in_(ids)).order_by(OrderItem.sort_order, OrderItem.id)
        for i in await self.db.scalars(rows):
            found[i.order_id].append(i)
        return found

    async def held(self, user_id: uuid.UUID) -> dict[tuple[uuid.UUID, str | None], int]:
        """Pieces kept aside by this person's own unpaid orders."""
        rows = await self.db.execute(
            select(OrderItem.product_id, OrderItem.size, func.sum(OrderItem.quantity))
            .join(Order, Order.id == OrderItem.order_id)
            .where(Order.user_id == user_id, Order.status == OrderStatus.pending_payment)
            .group_by(OrderItem.product_id, OrderItem.size)
        )
        return {(r[0], r[1]): r[2] for r in rows}

    async def slugs(self, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, str]:
        return {r[0]: r[1] for r in await self.db.execute(select(Product.id, Product.slug).where(Product.id.in_(ids)))}

    async def events(self, order_id: uuid.UUID) -> Sequence[tuple[OrderEvent, str | None]]:
        rows = (
            select(OrderEvent, func.coalesce(User.name, User.email))
            .outerjoin(User, User.id == OrderEvent.user_id)
            .where(OrderEvent.order_id == order_id)
            .order_by(OrderEvent.created_at, OrderEvent.id)
        )
        return [(r[0], r[1]) for r in await self.db.execute(rows)]

    async def note(self, order: Order, note: str | None = None, user_id: uuid.UUID | None = None) -> None:
        """Writes the present status, and why, into the history of the order."""
        self.db.add(OrderEvent(order_id=order.id, status=order.status, note=note, user_id=user_id))
        await self.db.flush()

    async def next_invoice_number(self, today: datetime) -> str:
        """26-27/00001: numbers run on without gaps, and start again each financial year (April to March)."""
        first = today.year if today.month >= 4 else today.year - 1
        year = f"{first % 100:02d}-{(first + 1) % 100:02d}"
        await self.db.execute(text("select pg_advisory_xact_lock(hashtext('invoice_number'))"))
        last = await self.db.scalar(
            text("select max(split_part(invoice_number, '/', 2)::int) from orders where invoice_number like :year"),
            {"year": f"{year}/%"},
        )
        return f"{year}/{(last or 0) + 1:05d}"

    async def counts(self) -> dict[OrderStatus, int]:
        rows = await self.db.execute(select(Order.status, func.count()).group_by(Order.status))
        return {status: n for status, n in rows}

    @staticmethod
    def matching(status: OrderStatus | None, q: str | None) -> list:
        where = [Order.status == status] if status else []
        if q:
            like = contains(q)
            # "98000 00077" finds a phone number, but the digits inside "BD123" do not
            phone = contains(re.sub(r"[\s()+-]", "", q) or q)
            where.append(
                or_(
                    Order.order_number.ilike(like),
                    Order.ship_name.ilike(like),
                    Order.email.ilike(like),
                    Order.ship_phone.like(phone),
                    Order.tracking_number.ilike(like),
                )
            )
        return where


class PaymentRepository(Repository[Payment]):
    model = Payment
    order_by = (Payment.created_at.desc(), Payment.id)

    async def by_gateway_order(self, gateway_order_id: str) -> Payment | None:
        return await self.db.scalar(select(Payment).where(Payment.gateway_order_id == gateway_order_id))

    async def of(self, order_id: uuid.UUID) -> Sequence[Payment]:
        return await self.all(Payment.order_id == order_id)

    async def captured(self, order_id: uuid.UUID) -> Payment | None:
        rows = await self.all(Payment.order_id == order_id, Payment.status == PaymentStatus.captured)
        return rows[0] if rows else None


class RefundRepository(Repository[Refund]):
    model = Refund
    order_by = (Refund.created_at, Refund.id)

    async def of(self, order_id: uuid.UUID) -> Sequence[Refund]:
        return await self.all(exists().where(Payment.id == Refund.payment_id, Payment.order_id == order_id))

    async def given(self, payment_id: uuid.UUID) -> int:
        r = Refund
        total = select(func.sum(r.amount_paise)).where(r.payment_id == payment_id, r.status != RefundStatus.failed)
        return int(await self.db.scalar(total) or 0)

    async def not_sent(self) -> Sequence[Refund]:
        return await self.all(Refund.status == RefundStatus.pending, Refund.gateway_refund_id.is_(None))

    async def heard_of(self, news: RefundNews) -> Refund | None:
        """By its number, or, when the news arrives before we have the number, by the payment and the amount."""
        r = Refund
        new = and_(
            r.status == RefundStatus.pending,
            r.gateway_refund_id.is_(None),
            r.amount_paise == news.amount,
            Payment.gateway_payment_id == news.payment_id,
        )
        rows = (
            select(r).join(Payment, Payment.id == r.payment_id).where(or_(r.gateway_refund_id == news.refund_id, new))
        )
        return await self.db.scalar(
            rows.order_by(r.gateway_refund_id.nulls_last(), r.created_at).limit(1).with_for_update(of=r)
        )
