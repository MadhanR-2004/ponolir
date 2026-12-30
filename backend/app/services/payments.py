"""Money for orders. Every way a payment can be reported (the browser, a webhook, our own question to the payment
service) ends in settle(), which does its work once however often it is called."""

import logging
import secrets
import uuid
from collections.abc import Sequence

from fastapi import BackgroundTasks

from app.core.errors import ApiError
from app.core.payments import GatewayError, PaymentNews, RefundNews, get_gateway
from app.core.ratelimit import limit
from app.core.security import utcnow
from app.db.session import DB
from app.models.enums import OrderStatus, PaymentStatus, RefundStatus
from app.models.orders import Order, Refund
from app.models.users import User
from app.schemas.orders import OrderAdminOut, OrderIn, OrderOut, PaidIn, PayOut
from app.services import order_emails
from app.services.orders import CAN_CANCEL, OrderAdminService

log = logging.getLogger("ponolir")
S = OrderStatus


class PaymentService:
    def __init__(self, db: DB, tasks: BackgroundTasks):
        self.db, self.orders, self.gateway = db, OrderAdminService(db, tasks), get_gateway()
        self.repo, self.payments, self.refunds = self.orders.repo, self.orders.payments, self.orders.refunds

    # ---- the customer
    async def _ask_first(self, orders: Sequence[Order]) -> None:
        """Before an unpaid order is given up: perhaps it was paid a moment ago."""
        for o in orders:
            try:
                await self.ask(o.id)
            except GatewayError as e:  # a payment that shows up later is refunded by settle()
                log.warning("could not ask about %s: %s", o.order_number, e)

    async def place(self, me: User, data: OrderIn) -> OrderOut:
        await self._ask_first([o for o in await self.repo.unpaid_of(me.id) if o.request_key != data.request_key])
        return await self.orders.place(me, data)

    async def cancel_mine(self, me: User, number: str) -> OrderOut:
        await self._ask_first([await self.orders.mine(me, number)])
        return await self.orders.cancel_mine(me, number)

    async def start(self, me: User, number: str) -> PayOut:
        """Opens a payment, or gives back the one that is already open, so nobody can pay the same order twice."""
        await limit("pay", str(me.id), 60, 3600)
        order = await self.repo.lock((await self.orders.mine(me, number)).id)
        left = int((order.expires_at - utcnow()).total_seconds()) if order.expires_at else 0
        if order.status != S.pending_payment or left < 60:
            raise ApiError(409, "This order can no longer be paid. Please order again from your bag", code="CLOSED")
        payment = next((p for p in await self.payments.of(order.id) if p.gateway == self.gateway.name), None)
        if payment is None:
            try:
                receipt = f"{order.order_number}-{secrets.token_hex(4)}"
                id_ = await self.gateway.create_order(order.total_paise, receipt)
            except GatewayError as e:
                log.error("payment for %s could not start: %s", order.order_number, e)
                raise ApiError(503, "The payment could not start. Please try again in a moment") from e
            payment = await self.payments.add(
                order_id=order.id,
                gateway=self.gateway.name,
                gateway_order_id=id_,
                amount_paise=order.total_paise,
            )
            await self.db.commit()
        return PayOut(
            gateway=payment.gateway,
            public_key=self.gateway.public_key,
            gateway_order_id=payment.gateway_order_id,
            amount_paise=payment.amount_paise,
            seconds_left=left,
            name=order.ship_name,
            email=order.email,
            phone=order.ship_phone,
        )

    async def paid(self, me: User, number: str, data: PaidIn) -> OrderOut:
        """The browser says it paid. The signature must be right, and the payment service must say the same."""
        order = await self.orders.mine(me, number)
        payment = await self.payments.by_gateway_order(data.gateway_order_id)
        if payment is None or payment.order_id != order.id:
            raise ApiError(400, "This payment does not belong to this order")
        if not self.gateway.signature_ok(payment.gateway_order_id, data.payment_id, data.signature):
            log.warning("wrong payment signature for %s", order.order_number)
            raise ApiError(400, "This payment could not be checked")
        return await self.check(me, number)

    async def check(self, me: User, number: str) -> OrderOut:
        """Asks the payment service what happened, for example when the browser was closed too early."""
        await limit("check", str(me.id), 120, 3600)
        order = await self.orders.mine(me, number)
        if order.status in (S.pending_payment, S.cancelled):
            try:
                await self.ask(order.id)
            except GatewayError as e:
                log.warning("could not ask about %s: %s", number, e)
        return await self.orders.show(await self.orders.mine(me, number))

    # ---- what the payment service tells us
    async def ask(self, order_id: uuid.UUID) -> None:
        for p in await self.payments.of(order_id):
            if p.gateway == self.gateway.name and p.status != PaymentStatus.captured:
                news = await self.gateway.payments(p.gateway_order_id)
                # a successful payment counts, however many failed ones there were
                if best := max(news, key=lambda n: n.status == PaymentStatus.captured, default=None):
                    await self.settle(best)

    async def hear(self, body: bytes, signature: str) -> None:
        news = self.gateway.read_webhook(body, signature)
        if isinstance(news, PaymentNews):
            await self.settle(news)
        elif isinstance(news, RefundNews):
            refund = await self.refunds.heard_of(news)
            if refund and refund.status == RefundStatus.pending:
                await self.refunds.change(refund, {"status": news.status, "gateway_refund_id": news.refund_id})
            await self.db.commit()

    async def settle(self, news: PaymentNews) -> None:
        found = await self.payments.by_gateway_order(news.order_id)
        if found is None:
            return  # not from this shop
        order = await self.repo.lock(found.order_id)
        payment = await self.db.get_one(type(found), found.id, populate_existing=True)
        if payment.status == PaymentStatus.captured or news.status == PaymentStatus.created:
            await self.db.commit()  # nothing changed; this lets go of the lock
            return
        if news.status == PaymentStatus.failed:
            await self.payments.change(payment, {"status": news.status, "error": news.error or "The payment failed"})
            await self.db.commit()
            return
        if news.amount != payment.amount_paise:
            await self.db.commit()
            log.error("%s: paid %s but %s was asked", order.order_number, news.amount, payment.amount_paise)
            return
        paid = {"status": news.status, "gateway_payment_id": news.payment_id, "method": news.method}
        await self.payments.change(payment, paid | {"error": None, "paid_at": utcnow()})
        # An order that ran out of time comes back if its pieces are still there. One that a person cancelled does not.
        if order.status == S.pending_payment or (order.expires_at and await self.orders.take_again(order)):
            await self.orders.confirm(order)
        else:
            await self.repo.note(order, "Paid after the order was cancelled, so the money goes back")
            await self.refunds.add(payment_id=payment.id, amount_paise=payment.amount_paise, reason="Paid too late")
            items = (await self.repo.items([order.id]))[order.id]
            self.orders.email(order, order_emails.cancelled(order, items, payment.amount_paise))
        await self.db.commit()

    # ---- refunds
    async def send_refund(self, refund: Refund) -> None:
        """Asks for the money to go back. Safe to repeat: the refund's own id is the key."""
        payment = await self.payments.must_get(refund.payment_id)
        if payment.gateway != self.gateway.name:
            return
        try:
            news = await self.gateway.refund(payment.gateway_payment_id, refund.amount_paise, refund.id)
            values = {"gateway_refund_id": news.refund_id, "status": news.status}
        except GatewayError as e:
            log.error("refund %s was not accepted: %s", refund.id, e)
            if not e.refused:
                return  # stays pending; tidy() tries again
            values = {"status": RefundStatus.failed}
        await self.db.refresh(refund, with_for_update=True)
        if refund.gateway_refund_id is None and refund.status == RefundStatus.pending:
            await self.refunds.change(refund, values)
        await self.db.commit()

    async def _refund(self, me: User, order: Order, amount: int | None, reason: str) -> Refund | None:
        payment = await self.payments.captured(order.id)
        left = payment.amount_paise - await self.refunds.given(payment.id) if payment else 0
        amount = left if amount is None else amount
        if amount > left:
            raise ApiError(400, "This is more than what is left of the payment", "amountPaise")
        if not amount:
            return None
        return await self.refunds.add(payment_id=payment.id, amount_paise=amount, reason=reason, made_by=me.id)

    async def refund(self, me: User, id_: uuid.UUID, amount: int, reason: str) -> OrderAdminOut:
        """Sends part or all of the money back. The order itself stays as it is."""
        await self.repo.must_get(id_, "Order")
        order = await self.repo.lock(id_)
        refund = await self._refund(me, order, amount, reason)
        await self.repo.note(order, f"Refund of {order_emails.rupees(amount)}: {reason}"[:300], me.id)
        await self.db.commit()
        await self.send_refund(refund)
        return await self.orders.detail(id_)

    async def cancel(self, me: User, id_: uuid.UUID, reason: str) -> OrderAdminOut:
        """Cancels an order that has not been sent, puts the pieces back, and returns the money."""
        await self._ask_first([await self.repo.must_get(id_, "Order")])
        order = await self.repo.lock(id_)
        if order.status not in CAN_CANCEL:
            raise ApiError(409, "This order was already sent or cancelled")
        refund = await self._refund(me, order, None, reason)
        await self.orders.cancel(order, reason, me.id)
        items = (await self.repo.items([order.id]))[order.id]
        self.orders.email(order, order_emails.cancelled(order, items, refund.amount_paise if refund else 0))
        await self.db.commit()
        if refund:
            await self.send_refund(refund)
        return await self.orders.detail(id_)

    # ---- every minute
    async def tidy(self) -> None:
        """Cancels orders that were not paid in time, after asking once more, and repeats refunds that did not go out.
        Several servers may do this at the same moment."""
        for id_ in await self.repo.overdue():
            try:
                await self.ask(id_)
            except GatewayError as e:
                log.warning("could not ask about an unpaid order, so it waits: %s", e)
                continue
            order = await self.repo.lock(id_)
            if order.status == S.pending_payment:
                await self.orders.cancel(order, "Not paid in time", expired=True)
            await self.db.commit()
        for refund in await self.refunds.not_sent():
            await self.send_refund(refund)
