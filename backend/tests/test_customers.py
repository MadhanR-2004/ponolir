import asyncio

import pytest

PHONE, EMAIL = "98000 00001", "buyer@example.com"


async def sign_in(client, codes, contact):
    assert (await client.post("/auth/code", json={"contact": contact})).status_code == 204
    sent = codes.popitem()[1]
    r = await client.post("/auth/login/code", json={"contact": contact, "code": sent})
    assert r.status_code == 200, r.text
    return r.json()


def other(code: str) -> str:
    return f"{(int(code) + 1) % 1_000_000:06d}"


async def test_phone_code_creates_then_finds_one_account(new_client, codes):
    a, b = new_client(), new_client()
    first = await sign_in(a, codes, PHONE)
    again = await sign_in(b, codes, "+91 9800000001")
    assert first["id"] == again["id"] and first["phone"] == "+919800000001"
    assert (await a.get("/account")).json()["id"] == first["id"]
    assert (await a.post("/auth/logout")).status_code == 204
    assert (await a.get("/account")).status_code == 401
    assert (await b.get("/account")).status_code == 200


async def test_code_works_once_and_locks_after_five_wrong_tries(web, codes):
    await web.post("/auth/code", json={"contact": "once@example.com"})
    code = codes["once@example.com"]
    login = {"contact": "once@example.com", "code": code}
    both = await asyncio.gather(*(web.post("/auth/login/code", json=login) for _ in range(5)))
    assert sorted(r.status_code for r in both) == [200, 400, 400, 400, 400]

    await web.post("/auth/code", json={"contact": "lock@example.com"})
    code = codes["lock@example.com"]
    for _ in range(5):
        r = await web.post("/auth/login/code", json={"contact": "lock@example.com", "code": other(code)})
        assert r.json()["error"]["code"] == "BAD_CODE"
    r = await web.post("/auth/login/code", json={"contact": "lock@example.com", "code": code})
    assert r.status_code == 400


async def test_only_the_newest_code_works_and_purpose_is_kept_apart(web, codes):
    await web.post("/auth/code", json={"contact": "new@example.com"})
    old = codes["new@example.com"]
    await web.post("/auth/code", json={"contact": "new@example.com"})
    if old != codes["new@example.com"]:
        r = await web.post("/auth/login/code", json={"contact": "new@example.com", "code": old})
        assert r.status_code == 400
    body = {"email": "new@example.com", "code": codes["new@example.com"], "password": "a good password"}
    assert (await web.post("/auth/password", json=body)).status_code == 400  # a login code cannot set a password


async def test_password_account_reset_signs_out_other_devices(new_client, codes):
    a, b = new_client(), new_client()

    async def set_password(client, password):
        await client.post("/auth/code", json={"contact": EMAIL, "purpose": "password_reset"})
        body = {"email": EMAIL.upper(), "code": codes[EMAIL], "password": password, "name": "A Buyer"}
        r = await client.post("/auth/password", json=body)
        assert r.status_code == 200, r.text

    await set_password(a, "first password")
    login = {"email": EMAIL, "password": "first password"}
    assert (await b.post("/auth/login/password", json=login)).status_code == 200
    await set_password(b, "second password")
    assert (await a.get("/account")).status_code == 401
    assert (await b.post("/auth/login/password", json=login)).status_code == 401
    r = await b.post("/auth/login/password", json={"email": "nobody@example.com", "password": "first password"})
    assert (r.status_code, r.json()["error"]["message"]) == (401, "Wrong email or password")


@pytest.mark.parametrize("contact", ["12345", "98000", "a@b", "' or 1=1--"])
async def test_bad_contacts_are_refused(web, contact):
    assert (await web.post("/auth/code", json={"contact": contact})).status_code == 400


async def test_code_requests_are_limited(web, codes):
    sent = [await web.post("/auth/code", json={"contact": "many@example.com"}) for _ in range(6)]
    assert [r.status_code for r in sent] == [204] * 5 + [429]


async def test_second_contact_needs_a_code_and_must_be_free(new_client, codes):
    a, b = new_client(), new_client()
    await sign_in(a, codes, "one@example.com")
    await sign_in(b, codes, "9800000002")
    await a.post("/auth/code", json={"contact": "9800000002"})
    r = await a.put("/account/contact", json={"contact": "9800000002", "code": codes["+919800000002"]})
    assert r.status_code == 409
    await a.post("/auth/code", json={"contact": "9800000003"})
    r = await a.put("/account/contact", json={"contact": "9800000003", "code": codes["+919800000003"]})
    assert r.json()["phone"] == "+919800000003"


async def test_people_can_change_their_name_only(web, codes):
    await sign_in(web, codes, "name@example.com")
    assert (await web.patch("/account", json={"name": "New Name"})).json()["name"] == "New Name"
    assert (await web.patch("/account", json={"role": "admin"})).status_code == 400


async def test_wishlist(web, codes):
    assert (await web.get("/account/wishlist")).status_code == 401
    await sign_in(web, codes, "wish@example.com")
    items = (await web.get("/products", params={"limit": 2})).json()["items"]
    ids = [i["id"] for i in items]
    r = await web.post("/account/wishlist", json={"ids": [*ids, ids[0], "00000000-0000-0000-0000-000000000000"]})
    assert r.status_code == 200 and len(r.json()) == 2
    assert (await web.delete(f"/account/wishlist/{ids[0]}")).status_code == 204
    assert [p["id"] for p in (await web.get("/account/wishlist")).json()] == [ids[1]]


async def test_enquiry_and_newsletter(web, admin):
    piece = (await web.get("/products/petal-ring")).json()
    size = piece["sizes"][0]["size"]
    body = {
        "kind": "product",
        "productId": piece["id"],
        "size": size,
        "name": "A Buyer",
        "phone": PHONE,
        "consent": True,
    }
    r = await web.post("/enquiries", json=body)
    assert r.status_code == 201 and r.json()["referenceNo"] > 0
    row = (await admin.get("/admin/enquiries", params={"status": "new"})).json()["items"][0]
    assert (row["productName"], row["size"], row["phone"]) == ("Petal Ring", size, "+919800000001")
    r = await admin.patch(f"/admin/enquiries/{row['id']}", json={"status": "contacted"})
    assert r.json()["status"] == "contacted"
    for email in ("news@example.com", "NEWS@example.com"):
        assert (await web.post("/newsletter", json={"email": email})).status_code == 204
    assert (await admin.get("/admin/newsletter")).json()["total"] == 1


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"consent": False}, "consent"),
        ({"phone": None}, "phone"),
        ({"phone": "123"}, "phone"),
        ({"email": "a@b"}, "email"),
        ({"name": "  "}, "name"),
        ({"message": "x" * 2001}, "message"),
        ({"kind": "product"}, "productId"),
        ({"size": "12"}, "size"),
        ({"preferredAt": "2020-01-01T10:00:00Z"}, "preferredAt"),
        ({"preferredAt": "2027-01-01T10:00:00"}, "preferredAt"),
        ({"status": "closed"}, "status"),
        ({"kind": "product", "productId": "00000000-0000-0000-0000-000000000000"}, "productId"),
    ],
)
async def test_wrong_enquiries_name_the_field(web, change, field):
    body = {"kind": "general", "name": "A Buyer", "phone": PHONE, "consent": True} | change
    r = await web.post("/enquiries", json=body)
    assert (r.status_code, r.json()["error"]["field"]) == (400, field), r.text


async def test_requests_from_other_websites_are_refused(web):
    r = await web.post("/newsletter", json={"email": "x@example.com"}, headers={"Origin": "https://evil.test"})
    assert r.status_code == 403
    r = await web.post("/newsletter", json={"email": "x@example.com"}, headers={"Origin": "http://shop.test"})
    assert r.status_code == 204
