"""Talking to Razorpay, with a stand-in for its server. The answers have the shape of its documentation."""

import json
import uuid

import httpx
import pytest
from pydantic import ValidationError
from test_orders import buyer, order, piece, put_in_bag, sql, stock  # noqa: F401  (fixtures)

from app.core.config import Settings
from app.core.payments import GatewayError, Razorpay, _sign
from app.models.enums import PaymentStatus, RefundStatus

KEYS = {
    "payment_provider": "razorpay",
    "razorpay_key_id": "rzp_test_key",
    "razorpay_key_secret": "key-secret",
    "razorpay_webhook_secret": "hook-secret",
}


class Server:
    """Remembers what it was asked."""

    def __init__(self):
        self.calls, self.payments, self.fail = [], [], None

    def __call__(self, r: httpx.Request) -> httpx.Response:
        self.calls.append(r)
        if self.fail:
            return httpx.Response(self.fail, json={"error": {"code": "X", "description": "Not today"}})
        if r.url.path == "/v1/orders":
            return httpx.Response(200, json={"id": f"order_{uuid.uuid4().hex[:14]}", "status": "created"})
        if r.url.path.endswith("/payments"):
            return httpx.Response(200, json={"count": len(self.payments), "items": self.payments})
        body = json.loads(r.content)
        return httpx.Response(
            200,
            json={"id": f"rfnd_{uuid.uuid4().hex[:14]}", "status": "pending", "payment_id": r.url.path.split("/")[3]}
            | body,
        )


@pytest.fixture
def server():
    return Server()


@pytest.fixture
def razorpay(server, monkeypatch):
    gateway = Razorpay(Settings(**KEYS), httpx.MockTransport(server))
    monkeypatch.setattr("app.services.payments.get_gateway", lambda: gateway)
    return gateway


def entity(order_id, status="captured", amount=2450000, id_="pay_1", **extra):
    return {"id": id_, "order_id": order_id, "status": status, "amount": amount, "method": "upi"} | extra


async def hook(web, event, secret="hook-secret", **payload):  # noqa: S107
    body = json.dumps({"entity": "event", "event": event, "payload": {k: {"entity": v} for k, v in payload.items()}})
    headers = {"X-Razorpay-Signature": _sign(secret, body.encode()), "Content-Type": "application/json"}
    return await web.post("/payments/webhook", content=body, headers=headers)


async def test_what_is_sent_to_razorpay(server):
    gateway = Razorpay(Settings(**KEYS), httpx.MockTransport(server))
    await gateway.create_order(2450000, "PON-000001-ab")
    r = server.calls[0]
    assert str(r.url) == "https://api.razorpay.com/v1/orders" and r.headers["authorization"].startswith("Basic ")
    assert json.loads(r.content) == {"amount": 2450000, "currency": "INR", "receipt": "PON-000001-ab"}
    key = uuid.uuid4()
    news = await gateway.refund("pay_1", 500, key)
    assert server.calls[1].url.path == "/v1/payments/pay_1/refund"
    assert server.calls[1].headers["x-refund-idempotency"] == str(key) and news.status == RefundStatus.pending
    server.payments = [entity("order_1", "authorized"), entity("order_1", "refunded"), entity("order_1", "failed")]
    states = [p.status for p in await gateway.payments("order_1")]
    assert states == [PaymentStatus.created, PaymentStatus.captured, PaymentStatus.failed]


@pytest.mark.parametrize(("status", "refused"), [(400, True), (401, False), (409, False), (500, False)])
async def test_when_razorpay_says_no(server, status, refused):
    server.fail = status
    with pytest.raises(GatewayError, match="Not today") as e:
        await Razorpay(Settings(**KEYS), httpx.MockTransport(server)).create_order(100, "x")
    assert e.value.refused is refused and "key-secret" not in str(e.value)


async def test_the_whole_way_with_razorpay(web, buyer, piece, admin, razorpay, server):  # noqa: F811
    c = await buyer()
    await put_in_bag(c, piece)
    placed = (await order(c)).json()
    n = placed["orderNumber"]
    window = (await c.post(f"/account/orders/{n}/pay")).json()
    assert (window["gateway"], window["publicKey"]) == ("razorpay", "rzp_test_key")
    assert "secret" not in json.dumps(window).lower()
    id_ = window["gatewayOrderId"]

    proof = {"gatewayOrderId": id_, "paymentId": "pay_a", "signature": _sign("key-secret", f"{id_}|pay_a".encode())}
    server.payments = [entity(id_, "authorized", id_="pay_a")]  # not our money yet
    assert (await c.post(f"/account/orders/{n}/paid", json=proof)).json()["status"] == "pending_payment"
    server.fail = 500  # Razorpay is down, the customer still gets an answer
    assert (await c.post(f"/account/orders/{n}/paid", json=proof)).json()["status"] == "pending_payment"
    server.fail = None

    failed = entity(id_, "failed", id_="pay_a", error_description="Bank said no")
    assert (await hook(web, "payment.failed", payment=failed)).status_code == 204
    assert (await c.get(f"/account/orders/{n}")).json()["paymentError"] == "Bank said no"
    paid = entity(id_, id_="pay_b")
    assert (await hook(web, "payment.captured", "wrong-secret", payment=paid)).status_code == 400
    assert (await hook(web, "payment.captured", payment=paid | {"amount": 100})).status_code == 204  # not enough
    assert (await c.get(f"/account/orders/{n}")).json()["status"] == "pending_payment"
    for _ in range(3):  # Razorpay may send the same news again, and in any order
        assert (await hook(web, "payment.captured", payment=paid)).status_code == 204
        assert (await hook(web, "payment.failed", payment=failed)).status_code == 204
    seen = (await admin.get(f"/admin/orders/{placed['id']}")).json()
    assert (seen["status"], len(seen["events"]), seen["payments"][0]["gatewayPaymentId"]) == ("confirmed", 2, "pay_b")

    r = (await admin.post(f"/admin/orders/{placed['id']}/cancel", json={"reason": "Broken"})).json()
    assert (r["status"], r["refunds"][0]["status"]) == ("cancelled", "pending")
    back = {"id": r["refunds"][0]["gatewayRefundId"], "payment_id": "pay_b", "amount": 2450000, "status": "processed"}
    for _ in range(2):
        assert (await hook(web, "refund.processed", refund=back)).status_code == 204
    assert (await c.get(f"/account/orders/{n}")).json()["refunds"][0]["status"] == "processed"
    assert (await stock(piece))["12"] == 1


async def test_refund_news_before_the_answer_and_refused_refunds(web, buyer, piece, admin, razorpay, server):  # noqa: F811
    c = await buyer()
    await put_in_bag(c, piece)
    placed = (await order(c)).json()
    id_ = (await c.post(f"/account/orders/{placed['orderNumber']}/pay")).json()["gatewayOrderId"]
    pay_id = f"pay_{uuid.uuid4().hex[:8]}"
    await hook(web, "payment.captured", payment=entity(id_, id_=pay_id))
    path = f"/admin/orders/{placed['id']}"
    server.fail = 400
    r = (await admin.post(f"{path}/refund", json={"amountPaise": 1000, "reason": "x"})).json()
    assert (r["refunds"][0]["status"], r["refundablePaise"]) == ("failed", 2450000)  # can be tried again
    server.fail = 500
    r = (await admin.post(f"{path}/refund", json={"amountPaise": 1000, "reason": "x"})).json()
    assert [x["status"] for x in r["refunds"]] == ["failed", "pending"]
    news = {"id": f"rfnd_{uuid.uuid4().hex[:8]}", "payment_id": pay_id, "amount": 1000, "status": "processed"}
    await hook(web, "refund.processed", refund=news)
    r = (await admin.get(path)).json()
    assert [x["status"] for x in r["refunds"]] == ["failed", "processed"]


async def test_other_news_is_ignored(web, razorpay):
    assert (await hook(web, "payment.captured", payment=entity("order_of_another_shop"))).status_code == 204
    refund = {"id": "rfnd_x", "payment_id": "p", "amount": 1, "status": "processed"}
    assert (await hook(web, "refund.processed", refund=refund)).status_code == 204
    assert (await hook(web, "order.paid", payment=entity("order_1"))).status_code == 204


async def test_the_payment_service_is_down(buyer, piece, razorpay, server):  # noqa: F811
    c = await buyer()
    await put_in_bag(c, piece)
    n = (await order(c)).json()["orderNumber"]
    server.fail = 500
    r = await c.post(f"/account/orders/{n}/pay")
    assert (r.status_code, r.json()["error"]["code"]) == (503, "UNAVAILABLE")
    server.fail = None
    assert (await c.post(f"/account/orders/{n}/pay")).status_code == 200
    # a payment window without the pretend service has no pretend button
    monkey = await c.post("/payments/pretend", json={"gatewayOrderId": "x", "accept": True})
    assert monkey.status_code == 404


def test_payment_settings():
    with pytest.raises(ValidationError, match="PONOLIR_RAZORPAY_KEY_SECRET"):
        Settings(payment_provider="razorpay", razorpay_key_id="x")
    live = {"environment": "production", "redis_url": "redis://x", "storage": "s3", "secret_key": "k" * 40,
            "allowed_origins": ["https://shop.test"]}  # fmt: skip
    with pytest.raises(ValidationError, match="cannot be test in production"):
        Settings(**live, payment_provider="test")
    with pytest.raises(ValidationError, match="PONOLIR_RAZORPAY_WEBHOOK_SECRET"):
        Settings(**live, **(KEYS | {"razorpay_webhook_secret": None}))
    assert Settings(**live, **KEYS).payment_provider == "razorpay"
