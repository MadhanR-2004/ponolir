"""Takes payments. The settings decide the service: Razorpay, or a pretend one for development.

The rest of the code only uses the Gateway methods below, so another service can be added here later.
Amounts are always in paise. Card numbers never reach this server."""

import hashlib
import hmac
import json
import logging
import secrets
import uuid
from dataclasses import dataclass
from functools import lru_cache
from typing import Protocol

import httpx

from app.core.config import Settings, get_settings
from app.core.errors import ApiError
from app.models.enums import PaymentGateway, PaymentStatus, RefundStatus

log = logging.getLogger("ponolir")
TIMEOUT = 10


class GatewayError(Exception):
    """refused: the service understood us and said no, so asking again will not help."""

    def __init__(self, message: str, refused: bool = False):
        super().__init__(message)
        self.refused = refused


@dataclass
class PaymentNews:
    """What the payment service says about one payment."""

    order_id: str
    payment_id: str
    status: PaymentStatus
    amount: int
    method: str | None = None
    error: str | None = None


@dataclass
class RefundNews:
    refund_id: str
    status: RefundStatus
    payment_id: str
    amount: int


class Gateway(Protocol):
    name: PaymentGateway
    public_key: str | None

    async def create_order(self, amount: int, receipt: str) -> str: ...
    def signature_ok(self, order_id: str, payment_id: str, signature: str) -> bool: ...
    async def payments(self, order_id: str) -> list[PaymentNews]: ...
    async def refund(self, payment_id: str, amount: int, key: uuid.UUID) -> RefundNews: ...
    def read_webhook(self, body: bytes, signature: str) -> PaymentNews | RefundNews | None: ...


def _sign(secret: str, message: bytes) -> str:
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


def _same(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


class Razorpay:
    """https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps"""

    name = PaymentGateway.razorpay

    def __init__(self, s: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self.public_key, self.secret = s.razorpay_key_id, s.razorpay_key_secret.get_secret_value()
        self.webhook_secret = s.razorpay_webhook_secret.get_secret_value() if s.razorpay_webhook_secret else None
        self.transport = transport

    async def _call(self, method: str, path: str, **kw) -> dict:
        try:
            async with httpx.AsyncClient(
                base_url="https://api.razorpay.com/v1",
                auth=(self.public_key, self.secret),
                timeout=TIMEOUT,
                transport=self.transport,
            ) as client:
                r = await client.request(method, path, **kw)
            data = r.json()
        except (httpx.HTTPError, ValueError) as e:
            raise GatewayError(f"Razorpay did not answer: {type(e).__name__}") from e
        if r.status_code != 200:
            reason = str((data.get("error") or {}).get("description") or "no reason given")[:200]
            # 409 = the same refund is still being handled; 401 = wrong keys, which can be corrected
            raise GatewayError(f"Razorpay answered {r.status_code}: {reason}", refused=r.status_code == 400)
        return data

    async def create_order(self, amount: int, receipt: str) -> str:
        data = {"amount": amount, "currency": "INR", "receipt": receipt}
        return (await self._call("POST", "/orders", json=data))["id"]

    def signature_ok(self, order_id: str, payment_id: str, signature: str) -> bool:
        return _same(_sign(self.secret, f"{order_id}|{payment_id}".encode()), signature)

    @staticmethod
    def _payment(p: dict) -> PaymentNews:
        # "refunded" was captured first; "authorized" is not our money yet, so it counts as still waiting
        status = {
            "captured": PaymentStatus.captured,
            "refunded": PaymentStatus.captured,
            "failed": PaymentStatus.failed,
        }
        return PaymentNews(
            order_id=p.get("order_id") or "",
            payment_id=p["id"],
            status=status.get(p["status"], PaymentStatus.created),
            amount=p["amount"],
            method=p.get("method"),
            error=(p.get("error_description") or None) and p["error_description"][:300],
        )

    @staticmethod
    def _refund(r: dict) -> RefundNews:
        known = {"processed": RefundStatus.processed, "failed": RefundStatus.failed}
        return RefundNews(r["id"], known.get(r["status"], RefundStatus.pending), r["payment_id"], r["amount"])

    async def payments(self, order_id: str) -> list[PaymentNews]:
        return [self._payment(p) for p in (await self._call("GET", f"/orders/{order_id}/payments"))["items"]]

    async def refund(self, payment_id: str, amount: int, key: uuid.UUID) -> RefundNews:
        """The key makes it safe to ask again after a lost answer: the money goes back only once."""
        headers = {"X-Refund-Idempotency": str(key)}
        return self._refund(
            await self._call("POST", f"/payments/{payment_id}/refund", json={"amount": amount}, headers=headers)
        )

    def read_webhook(self, body: bytes, signature: str) -> PaymentNews | RefundNews | None:
        if not self.webhook_secret or not _same(_sign(self.webhook_secret, body), signature):
            raise ApiError(400, "The signature is not right")
        event = json.loads(body)
        if event["event"] in ("payment.captured", "payment.failed"):
            return self._payment(event["payload"]["payment"]["entity"])
        if event["event"] in ("refund.processed", "refund.failed"):
            return self._refund(event["payload"]["refund"]["entity"])
        return None


class PretendGateway:
    """Development only. The website shows its own window where a payment can be accepted or declined."""

    name = PaymentGateway.test
    public_key = None

    def __init__(self):
        self.secret = get_settings().secret_key.get_secret_value()
        self.seen: dict[str, PaymentNews] = {}

    async def create_order(self, amount: int, receipt: str) -> str:
        id_ = f"test_order_{secrets.token_hex(8)}"
        return id_

    def finish(self, order_id: str, amount: int, accept: bool) -> tuple[str, str]:
        """What a customer does in the payment window. Returns the payment id and its signature."""
        id_ = f"test_pay_{secrets.token_hex(8)}"
        status = PaymentStatus.captured if accept else PaymentStatus.failed
        error = None if accept else "The payment was declined"
        self.seen[order_id] = PaymentNews(order_id, id_, status, amount, "test", error)
        return id_, _sign(self.secret, f"{order_id}|{id_}".encode())

    def signature_ok(self, order_id: str, payment_id: str, signature: str) -> bool:
        return _same(_sign(self.secret, f"{order_id}|{payment_id}".encode()), signature)

    async def payments(self, order_id: str) -> list[PaymentNews]:
        return [self.seen[order_id]] if order_id in self.seen else []

    async def refund(self, payment_id: str, amount: int, key: uuid.UUID) -> RefundNews:
        return RefundNews(f"test_refund_{key.hex}", RefundStatus.processed, payment_id, amount)

    def read_webhook(self, body: bytes, signature: str) -> None:
        raise ApiError(404, "Not found")


@lru_cache
def get_gateway() -> Gateway:
    s = get_settings()
    if s.payment_provider == "razorpay":
        return Razorpay(s)
    if s.is_production:
        raise ApiError(503, "Online payment is not set up yet")
    return PretendGateway()
