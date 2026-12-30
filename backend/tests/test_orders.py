"""Buying, from the bag to the refund, with the pretend payment service. test_payments.py has Razorpay."""

import asyncio
import re
import uuid

import pytest
from sqlalchemy import text
from test_customers import sign_in

from app.core.payments import GatewayError, get_gateway
from app.db.session import get_sessionmaker
from app.services.tidy import tidy_orders

HOME = {
    "name": "A Buyer",
    "phone": "98000 00001",
    "line1": "12 Church Street",
    "city": "Bengaluru",
    "state": "Karnataka",
    "pincode": "560001",
}


async def sql(statement, **values):
    async with get_sessionmaker()() as db:
        r = await db.execute(text(statement), values)
        rows = r.mappings().all() if r.returns_rows else []
        await db.commit()
        return rows


@pytest.fixture
def buyer(new_client, codes):
    async def make(name=None):
        c = new_client()
        await sign_in(c, codes, f"{name or uuid.uuid4().hex}@example.com")
        c.address = (await c.post("/account/addresses", json=HOME)).json()["id"]
        return c

    return make


@pytest.fixture
async def piece(admin):
    """A published piece of ₹24,500 with one left in size 12 and three in size 13."""
    model = (await admin.get("/products/petal-ring")).json()
    full = (await admin.get(f"/admin/products/{model['id']}")).json()
    photos = [{k: i[k] for k in ("key", "alt", "role")} for i in full["images"]]
    data = {
        "name": "Order Ring",
        "categoryId": full["categoryId"],
        "status": "published",
        "pricePaise": 2450000,
        "sizes": [{"size": "12", "quantity": 1}, {"size": "13", "quantity": 3}],
        "images": photos,
    }
    r = await admin.post("/admin/products", json=data)
    assert r.status_code == 201, r.text
    yield r.json()
    await admin.delete(f"/admin/products/{r.json()['id']}")


async def stock(piece):
    rows = await sql("select sizes, quantity from product where id = :id", id=piece["id"])
    sizes = {s["size"]: s["quantity"] for s in rows[0]["sizes"]}
    assert rows[0]["quantity"] == sum(sizes.values())
    return sizes


async def put_in_bag(c, piece, size="12", quantity=1):
    r = await c.post("/account/cart", json={"items": [{"productId": piece["id"], "size": size, "quantity": quantity}]})
    assert r.status_code == 200, r.text
    return r.json()


async def order(c, total=None, key=None, **extra):
    total = total or (await c.get("/account/cart")).json()["totalPaise"]
    body = {"requestKey": str(key or uuid.uuid4()), "addressId": c.address, "totalPaise": total} | extra
    return await c.post("/account/orders", json=body)


async def pay(c, number, accept=True):
    window = (await c.post(f"/account/orders/{number}/pay")).json()
    r = await c.post("/payments/pretend", json={"gatewayOrderId": window["gatewayOrderId"], "accept": accept})
    return r.json()


async def buy(c, piece, size="12", quantity=1):
    await put_in_bag(c, piece, size, quantity)
    placed = (await order(c)).json()
    r = await c.post(f"/account/orders/{placed['orderNumber']}/paid", json=await pay(c, placed["orderNumber"]))
    assert r.status_code == 200, r.text
    return r.json()


async def test_buying_a_piece(buyer, piece, admin):
    c = await buyer("happy")
    bag = await put_in_bag(c, piece, "13", 2)
    assert (bag["totalPaise"], bag["shippingPaise"], bag["ready"]) == (4900000, 0, True)
    r = await order(c)
    placed = r.json()
    assert r.status_code == 201 and re.fullmatch(r"PON-\d{6}", placed["orderNumber"])
    assert (placed["status"], placed["email"], placed["invoiceNumber"]) == (
        "pending_payment", "happy@example.com", None)  # fmt: skip
    assert await stock(piece) == {"12": 1, "13": 1}  # kept aside at once
    assert len((await c.get("/account/cart")).json()["items"]) == 1  # the bag stays until it is paid

    done = (
        await c.post(f"/account/orders/{placed['orderNumber']}/paid", json=await pay(c, placed["orderNumber"]))
    ).json()
    assert (done["status"], done["paymentMethod"], done["expiresAt"]) == ("confirmed", "test", None)
    assert re.fullmatch(r"\d\d-\d\d/\d{5}", done["invoiceNumber"])
    assert [s["status"] for s in done["steps"]] == ["pending_payment", "confirmed"]
    assert (await c.get("/account/cart")).json()["items"] == []
    assert (await c.get("/account/orders")).json()["items"][0]["items"][0]["name"] == "Order Ring"

    # what the customer sees never contains the admin's part
    assert not {"adminNote", "payments", "events", "userId"} & done.keys()
    found = (await admin.get("/admin/orders", params={"q": placed["orderNumber"].lower()})).json()["items"]
    assert [o["id"] for o in found] == [placed["id"]]
    assert (await admin.get("/admin/orders", params={"q": "98000 00001"})).json()["total"] >= 1


async def test_buying_needs_an_account_and_orders_are_private(web, buyer, piece):
    for path in ("/account/cart", "/account/orders", "/account/addresses"):
        assert (await web.get(path)).status_code == 401
    a, b = await buyer(), await buyer()
    done = await buy(a, piece)
    n = done["orderNumber"]
    assert (await b.get(f"/account/orders/{n}")).status_code == 404
    for step in ("pay", "check", "cancel"):
        assert (await b.post(f"/account/orders/{n}/{step}")).status_code == 404
    assert (await b.patch(f"/account/addresses/{a.address}", json={"city": "x"})).status_code == 404
    assert (await b.delete(f"/account/addresses/{a.address}")).status_code == 404
    line = (await put_in_bag(a, piece, "13"))["items"][0]["id"]
    assert (await b.delete(f"/account/cart/{line}")).status_code == 404
    await put_in_bag(b, piece, "13")
    assert (await order(b, addressId=a.address)).status_code == 404
    assert (await a.get("/admin/orders")).status_code == 403


async def test_two_people_and_one_last_piece(buyer, piece):
    people = [await buyer() for _ in range(4)]
    for c in people:
        await put_in_bag(c, piece, "12")
    answers = await asyncio.gather(*(order(c) for c in people))
    assert sorted(r.status_code for r in answers) == [201, 409, 409, 409]
    assert {r.json()["error"]["message"] for r in answers if r.status_code == 409} == {"Order Ring: Sold out"}
    assert (await stock(piece))["12"] == 0


async def test_a_double_click_gives_one_order_and_one_payment(buyer, piece):
    c, key = await buyer(), uuid.uuid4()
    await put_in_bag(c, piece, "13")
    answers = await asyncio.gather(*(order(c, total=2450000, key=key) for _ in range(4)))
    assert len({r.json()["orderNumber"] for r in answers}) == 1
    assert (await stock(piece))["13"] == 2
    n = answers[0].json()["orderNumber"]
    windows = await asyncio.gather(*(c.post(f"/account/orders/{n}/pay") for _ in range(4)))
    assert len({w.json()["gatewayOrderId"] for w in windows}) == 1
    proof = await pay(c, n)
    done = await asyncio.gather(*(c.post(f"/account/orders/{n}/paid", json=proof) for _ in range(4)))
    assert {(r.status_code, r.json()["status"]) for r in done} == {(200, "confirmed")}
    assert [s["status"] for s in done[0].json()["steps"]] == ["pending_payment", "confirmed"]
    other = await buyer()
    await put_in_bag(other, piece, "13")
    assert (await order(other, key=key)).status_code == 409


async def test_the_price_comes_from_the_shop(buyer, piece, admin):
    c = await buyer()
    await put_in_bag(c, piece, "13")
    assert (await order(c, total=100)).json()["error"]["code"] == "BAG_CHANGED"
    assert (await order(c, total=2450000, pricePaise=1)).status_code == 400
    await admin.patch(f"/admin/products/{piece['id']}", json={"pricePaise": 3000000, "salePricePaise": 2900000})
    assert (await order(c, total=2450000)).json()["error"]["code"] == "BAG_CHANGED"
    bag = (await c.get("/account/cart")).json()
    assert (bag["items"][0]["pricePaise"], bag["items"][0]["listPricePaise"]) == (2900000, 3000000)
    placed = (await order(c)).json()
    await admin.patch(f"/admin/products/{piece['id']}", json={"name": "New name", "pricePaise": 5000000})
    again = (await c.get(f"/account/orders/{placed['orderNumber']}")).json()
    assert (again["items"][0]["name"], again["totalPaise"]) == ("Order Ring", 2900000)


async def test_shipping_and_tax(buyer, piece, admin):
    change = {"shippingFeePaise": 15000, "freeShippingAbovePaise": 4000000, "gstRate": 3, "hsnCode": "7117"}
    assert (await admin.patch("/admin/settings", json=change)).status_code == 200
    try:
        c = await buyer()
        bag = await put_in_bag(c, piece, "13")
        assert (bag["shippingPaise"], bag["totalPaise"]) == (15000, 2465000)
        assert (await order(c)).json()["taxPaise"] == round(2465000 * 3 / 103)
        assert (await put_in_bag(c, piece, "13"))["shippingPaise"] == 0
        rows = await sql("select gst_rate, hsn_code from order_item where product_id = :id", id=piece["id"])
        assert (float(rows[0]["gst_rate"]), rows[0]["hsn_code"]) == (3, "7117")
    finally:
        back = {"shippingFeePaise": 0, "freeShippingAbovePaise": None, "gstRate": 0, "hsnCode": None}
        assert (await admin.patch("/admin/settings", json=back)).status_code == 200


async def test_shipping_by_state(buyer, piece, admin):
    change = {"shippingFeePaise": 5000, "homeState": "Karnataka", "homeShippingFeePaise": 4000}
    assert (await admin.patch("/admin/settings", json=change)).status_code == 200
    try:
        c = await buyer()
        far = (await c.post("/account/addresses", json=HOME | {"state": "Kerala", "pincode": "682001"})).json()["id"]
        bag = await put_in_bag(c, piece, "13")  # no address yet, so from the least to the most
        assert (bag["shippingFromPaise"], bag["shippingPaise"], bag["addressId"]) == (4000, 5000, None)

        async def fee(address):
            r = (await c.get("/account/cart", params={"addressId": address})).json()
            assert r["shippingFromPaise"] == r["shippingPaise"] and r["addressId"] == address
            assert r["totalPaise"] == r["subtotalPaise"] + r["shippingPaise"]
            return r["shippingPaise"]

        assert (await fee(c.address), await fee(far)) == (4000, 5000)

        def buy(address, total):
            body = {"requestKey": str(uuid.uuid4()), "addressId": address, "totalPaise": total}
            return c.post("/account/orders", json=body)

        # the state of the address decides, whatever total the browser sends
        assert (await buy(far, 2454000)).json()["error"]["code"] == "BAG_CHANGED"
        placed = await buy(far, 2455000)
        assert placed.status_code == 201 and placed.json()["shippingPaise"] == 5000
        assert (await buy(c.address, 2454000)).json()["shippingPaise"] == 4000
        # somebody else's address
        assert (await (await buyer()).get("/account/cart", params={"addressId": far})).status_code == 404
        # free above an amount counts for both
        assert (await admin.patch("/admin/settings", json={"freeShippingAbovePaise": 100})).status_code == 200
        assert (await fee(c.address), await fee(far)) == (0, 0)
    finally:
        back = {"shippingFeePaise": 0, "homeState": None, "homeShippingFeePaise": None, "freeShippingAbovePaise": None}
        assert (await admin.patch("/admin/settings", json=back)).status_code == 200


@pytest.mark.parametrize(
    ("change", "field"),
    [({"gstRate": 100}, "gstRate"), ({"homeState": "Karnataka"}, "homeShippingFeePaise"),
     ({"homeShippingFeePaise": 4000}, "homeState"), ({"homeState": "Texas"}, "homeState"),
     ({"hsnCode": "12"}, "hsnCode"), ({"gstin": "29ABC"}, "gstin"),
     ({"shippingFeePaise": -1}, "shippingFeePaise"), ({"freeShippingAbovePaise": 0}, "freeShippingAbovePaise")],
)  # fmt: skip
async def test_wrong_order_settings(admin, change, field):
    r = await admin.patch("/admin/settings", json=change)
    assert (r.status_code, r.json()["error"]["field"]) == (400, field)


@pytest.mark.parametrize(
    ("change", "field"),
    [({"pincode": "56001"}, "pincode"), ({"pincode": "012345"}, "pincode"), ({"state": "Texas"}, "state"),
     ({"phone": "123"}, "phone"), ({"name": " "}, "name"), ({"userId": "x"}, "userId"), ({"city": None}, "city")],
)  # fmt: skip
async def test_wrong_addresses_name_the_field(buyer, change, field):
    c = await buyer()
    r = await c.post("/account/addresses", json=HOME | change)
    assert (r.status_code, r.json()["error"]["field"]) == (400, field)
    r = await c.patch(f"/account/addresses/{c.address}", json=change)
    assert (r.status_code, r.json()["error"]["field"]) == (400, field)


async def test_one_default_address(buyer):
    c = await buyer()
    made = await asyncio.gather(*(c.post("/account/addresses", json=HOME | {"isDefault": True}) for _ in range(3)))
    assert {r.status_code for r in made} == {201}
    saved = (await c.get("/account/addresses")).json()
    assert [a["isDefault"] for a in saved] == [True, False, False, False]
    assert (await c.delete(f"/account/addresses/{saved[0]['id']}")).status_code == 204


async def test_bag(web, buyer, piece):
    ask = {"items": [{"productId": piece["id"], "size": "12", "quantity": 3}, {"productId": str(uuid.uuid4())}]}
    bag = (await web.post("/cart/quote", json=ask)).json()
    assert [(i["most"], i["problem"], i["id"]) for i in bag["items"]] == [(1, "Only 1 left", None)]
    assert (bag["ready"], bag["totalPaise"]) == (False, 0)

    c = await buyer()
    one = {"productId": piece["id"]}
    r = await c.post("/account/cart", json={"items": [one]})
    assert (r.status_code, r.json()["error"]["field"]) == (409, "size")
    r = await c.post("/account/cart", json={"items": [one | {"size": "12", "quantity": 2}]})
    assert r.json()["error"]["message"] == "Only 1 left"
    assert (await c.post("/account/cart", json={"items": [one | {"size": "12", "quantity": 0}]})).status_code == 400
    r = await c.post("/account/cart", json=ask)  # a visitor's bag: what is possible is taken over
    assert [i["quantity"] for i in r.json()["items"]] == [1]
    await asyncio.gather(*(put_in_bag(c, piece, "13") for _ in range(5)))
    lines = {i["size"]: i for i in (await c.get("/account/cart")).json()["items"]}
    assert (len(lines), lines["13"]["quantity"]) == (2, 3)  # never more than there are
    r = await c.patch(f"/account/cart/{lines['13']['id']}", json={"quantity": 9})
    assert r.json()["items"][1]["problem"] == "Only 3 left"
    assert (await order(c, total=2450000)).status_code == 409
    r = await c.delete(f"/account/cart/{lines['13']['id']}")
    assert r.json()["ready"] is True


async def test_starting_again_does_not_compete_with_your_own_order(buyer, piece):
    c = await buyer()
    await put_in_bag(c, piece, "12")
    first = (await order(c)).json()
    assert (await c.get("/account/cart")).json()["ready"] is True  # the last piece is kept for this person
    second = (await order(c)).json()
    assert second["orderNumber"] != first["orderNumber"] and (await stock(piece))["12"] == 0
    assert (await c.get(f"/account/orders/{first['orderNumber']}")).json()["status"] == "cancelled"
    r = await c.post(f"/account/orders/{second['orderNumber']}/cancel")
    assert r.json()["status"] == "cancelled" and (await stock(piece))["12"] == 1
    r = await c.post(f"/account/orders/{second['orderNumber']}/pay")
    assert r.json()["error"]["code"] == "CLOSED"


async def test_declined_then_paid(buyer, piece):
    c = await buyer()
    await put_in_bag(c, piece)
    n = (await order(c)).json()["orderNumber"]
    r = await c.post(f"/account/orders/{n}/paid", json=await pay(c, n, accept=False))
    assert (r.json()["status"], r.json()["paymentError"]) == ("pending_payment", "The payment was declined")
    r = await c.post(f"/account/orders/{n}/paid", json=await pay(c, n))
    assert (r.json()["status"], r.json()["paymentError"]) == ("confirmed", None)


async def test_a_forged_payment_is_refused(buyer, piece):
    c = await buyer()
    await put_in_bag(c, piece)
    n = (await order(c)).json()["orderNumber"]
    id_ = (await c.post(f"/account/orders/{n}/pay")).json()["gatewayOrderId"]
    fake = {"gatewayOrderId": id_, "paymentId": "pay_fake", "signature": "0" * 64}
    assert (await c.post(f"/account/orders/{n}/paid", json=fake)).status_code == 400
    paid = await buy(await buyer(), piece, "13")  # the real proof of somebody else's payment
    other = await sql("select gateway_order_id, gateway_payment_id from payment p join orders o on o.id = p.order_id "
                      "where order_number = :n", n=paid["orderNumber"])  # fmt: skip
    from app.core.payments import _sign

    pair = f"{other[0]['gateway_order_id']}|{other[0]['gateway_payment_id']}"
    real = {
        "gatewayOrderId": other[0]["gateway_order_id"],
        "paymentId": other[0]["gateway_payment_id"],
        "signature": _sign(get_gateway().secret, pair.encode()),
    }
    assert (await c.post(f"/account/orders/{n}/paid", json=real)).status_code == 400
    assert (await c.get(f"/account/orders/{n}")).json()["status"] == "pending_payment"


async def overdue(number):
    await sql("update orders set expires_at = now() - interval '1 second' where order_number = :n", n=number)


async def test_unpaid_orders_end_by_themselves(buyer, piece):
    c = await buyer()
    await put_in_bag(c, piece)
    n = (await order(c)).json()["orderNumber"]
    await tidy_orders()
    assert (await c.get(f"/account/orders/{n}")).json()["status"] == "pending_payment"
    await overdue(n)
    assert (await c.post(f"/account/orders/{n}/pay")).status_code == 409
    await asyncio.gather(tidy_orders(), tidy_orders(), tidy_orders())
    assert (await c.get(f"/account/orders/{n}")).json()["status"] == "cancelled"
    assert (await stock(piece))["12"] == 1  # put back once


async def test_paid_but_the_browser_closed(buyer, piece):
    c = await buyer()
    await put_in_bag(c, piece)
    n = (await order(c)).json()["orderNumber"]
    await pay(c, n)
    await overdue(n)
    await tidy_orders()  # asks the payment service before giving up
    assert (await c.get(f"/account/orders/{n}")).json()["status"] == "confirmed"


async def test_payment_after_the_time_was_up(buyer, piece, admin):
    c = await buyer()
    await put_in_bag(c, piece)
    n = (await order(c)).json()["orderNumber"]
    await c.post(f"/account/orders/{n}/pay")
    await overdue(n)
    await tidy_orders()
    await pay_closed(n)
    assert (await c.post(f"/account/orders/{n}/check")).json()["status"] == "confirmed"  # the piece was still there
    assert (await stock(piece))["12"] == 0

    d, e = await buyer(), await buyer()
    await put_in_bag(d, piece, "13", 3)
    late = (await order(d)).json()
    await d.post(f"/account/orders/{late['orderNumber']}/pay")
    await overdue(late["orderNumber"])
    await tidy_orders()
    await buy(e, piece, "13", 1)
    await pay_closed(late["orderNumber"])
    seen = (await d.post(f"/account/orders/{late['orderNumber']}/check")).json()
    assert (seen["status"], [r["status"] for r in seen["refunds"]]) == ("cancelled", ["pending"])
    await tidy_orders()
    seen = (await admin.get(f"/admin/orders/{late['id']}")).json()
    assert (seen["status"], seen["refunds"][0]["status"], seen["refundablePaise"]) == ("cancelled", "processed", 0)
    assert (await stock(piece))["13"] == 2


async def pay_closed(number):
    """Pays in a window that was still open."""
    rows = await sql("select gateway_order_id, amount_paise from payment p join orders o on o.id = p.order_id "
                     "where order_number = :n", n=number)  # fmt: skip
    get_gateway().finish(rows[0]["gateway_order_id"], rows[0]["amount_paise"], True)


async def test_payment_for_an_order_the_customer_cancelled_goes_back(buyer, piece):
    c = await buyer()
    await put_in_bag(c, piece)
    n = (await order(c)).json()["orderNumber"]
    await c.post(f"/account/orders/{n}/pay")
    await c.post(f"/account/orders/{n}/cancel")
    await pay_closed(n)
    seen = (await c.post(f"/account/orders/{n}/check")).json()
    assert (seen["status"], len(seen["refunds"])) == ("cancelled", 1)
    assert (await stock(piece))["12"] == 1


async def test_cancelling_just_after_paying_keeps_the_order(buyer, piece):
    c = await buyer()
    await put_in_bag(c, piece)
    n = (await order(c)).json()["orderNumber"]
    await pay(c, n)
    assert (await c.post(f"/account/orders/{n}/cancel")).status_code == 409
    assert (await c.get(f"/account/orders/{n}")).json()["status"] == "confirmed"


async def test_admin_sends_an_order(buyer, piece, admin, monkeypatch):
    sent = []

    async def keep(to, subject, plain, html):
        sent.append((to, subject, plain))

    monkeypatch.setattr("app.services.orders.send_later", keep)
    done = await buy(await buyer("post"), piece)
    path = f"/admin/orders/{done['id']}"
    before = (await admin.get("/admin/orders/counts")).json()
    assert before["confirmed"] >= 1 and set(before) >= {
        "packed",
        "shipped",
        "delivered",
        "cancelled",
        "pending_payment",
    }
    assert (await admin.patch(path, json={"status": "shipped", "courier": "x"})).status_code == 409  # not packed yet
    assert (await admin.patch(path, json={"status": "packed"})).json()["next"] == "shipped"
    r = await admin.patch(path, json={"status": "shipped"})
    assert (r.status_code, r.json()["error"]["field"]) == (400, "courier")
    bad = {"trackingUrl": "javascript:alert(1)"}
    assert (await admin.patch(path, json=bad)).json()["error"]["field"] == "trackingUrl"
    assert (await admin.patch(path, json={"totalPaise": 1})).status_code == 400
    body = {"status": "shipped", "courier": "Blue Dart", "trackingNumber": "SHIP-1", "adminNote": "gift wrap"}
    r = (await admin.patch(path, json=body)).json()
    assert (r["status"], r["canCancel"], r["adminNote"]) == ("shipped", False, "gift wrap")
    after = (await admin.get("/admin/orders/counts")).json()
    assert (after["confirmed"], after["shipped"]) == (before["confirmed"] - 1, before["shipped"] + 1)
    (row,) = (await admin.get("/admin/orders", params={"q": "SHIP-1"})).json()["items"]
    assert (row["id"], row["courier"]) == (done["id"], "Blue Dart")
    assert (await admin.post(f"{path}/cancel", json={"reason": "x"})).status_code == 409
    r = (await admin.patch(path, json={"status": "delivered"})).json()
    assert [e["status"] for e in r["events"]] == ["pending_payment", "confirmed", "packed", "shipped", "delivered"]
    assert r["events"][-1]["by"] == "Admin"
    assert [s[1].split(" ", 3)[3] for s in sent] == ["is confirmed", "is on its way"]
    assert sent[0][0] == "post@example.com" and "₹24,500" in sent[0][2] and "Blue Dart" in sent[1][2]


async def test_admin_cancels_and_refunds(buyer, piece, admin, monkeypatch):
    done = await buy(await buyer(), piece, "13", 2)
    path = f"/admin/orders/{done['id']}"
    r = await admin.post(f"{path}/refund", json={"amountPaise": 4900001, "reason": "x"})
    assert (r.status_code, r.json()["error"]["field"]) == (400, "amountPaise")
    r = (await admin.post(f"{path}/refund", json={"amountPaise": 900000, "reason": "Small mark"})).json()
    assert (r["status"], r["refundablePaise"], r["refunds"][0]["status"]) == ("confirmed", 4000000, "processed")

    await tidy_orders()  # sends what other tests left waiting
    gateway, real, keys = get_gateway(), get_gateway().refund, []

    async def broken(payment_id, amount, key):
        keys.append(key)
        raise GatewayError("no answer")

    monkeypatch.setattr(gateway, "refund", broken)
    both = await asyncio.gather(*(admin.post(f"{path}/cancel", json={"reason": "Out of gold"}) for _ in range(3)))
    assert sorted(x.status_code for x in both) == [200, 409, 409]
    assert await stock(piece) == {"12": 1, "13": 3}
    r = (await admin.get(path)).json()
    assert [(x["amountPaise"], x["status"]) for x in r["refunds"]] == [(900000, "processed"), (4000000, "pending")]
    await tidy_orders()

    async def works(payment_id, amount, key):
        keys.append(key)
        return await real(payment_id, amount, key)

    monkeypatch.setattr(gateway, "refund", works)
    await tidy_orders()
    assert len(keys) == 3 and len(set(keys)) == 1  # the same key each time, so the money goes back once
    r = (await admin.get(path)).json()
    assert (r["refunds"][1]["status"], r["refundablePaise"]) == ("processed", 0)
    await tidy_orders()
    assert len(keys) == 3


async def test_an_admin_saving_other_fields_does_not_bring_back_sold_stock(buyer, piece, admin):
    c = await buyer()
    await put_in_bag(c, piece)
    await order(c)
    path = f"/admin/products/{piece['id']}"
    assert (await admin.patch(path, json={"careNotes": "Keep dry", "stockSeen": 4})).status_code == 200
    old_page = {"sizes": piece["sizes"], "stockSeen": 4}
    assert (await admin.patch(path, json=old_page)).status_code == 409
    assert (await stock(piece))["12"] == 0
    assert (await admin.patch(path, json=old_page | {"stockSeen": 3})).status_code == 200


async def test_invoice_numbers_have_no_gaps(buyer, piece):
    people = [await buyer() for _ in range(3)]
    done = await asyncio.gather(*(buy(c, piece, "13") for c in people))
    numbers = sorted(int(o["invoiceNumber"].split("/")[1]) for o in done)
    assert numbers == list(range(numbers[0], numbers[0] + 3))
