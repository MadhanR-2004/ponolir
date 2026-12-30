import uuid

import pytest

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 100
NOTHING = "00000000-0000-0000-0000-000000000000"


def ok(r, status=200):
    assert r.status_code == status, r.text
    return r.json() if r.content else None


async def upload(admin, data=PNG, mime="image/png"):
    ticket = ok(await admin.post("/admin/uploads", json={"mimeType": mime, "sizeBytes": len(data)}), 201)
    ok(await admin.put(ticket["url"], content=data, headers=ticket["headers"]))
    return ticket["key"]


async def category(admin, name="Rings"):
    return next(c["id"] for c in ok(await admin.get("/admin/categories")) if c["name"] == name)


async def test_a_sub_category_can_have_its_own(admin, web):
    rows = {c["name"]: c for c in ok(await admin.get("/admin/categories"))}
    chain = next(p for p in ok(await admin.get("/admin/products", params={"q": "Three-bead"}))["items"])
    ok(await admin.patch(f"/admin/products/{chain['id']}", json={"categoryId": rows["Tulip chain"]["id"]}))
    for path in ("neckwear", "neckwear/chains", "neckwear/chains/tulip-chain"):
        found = ok(await web.get("/products", params={"category": path}))["items"]
        assert chain["id"] in [p["id"] for p in found], path
    crumbs = ok(await web.get("/products/three-bead-chain"))["breadcrumb"]
    assert [c["path"] for c in crumbs] == ["neckwear", "neckwear/chains", "neckwear/chains/tulip-chain"]
    ok(await admin.patch(f"/admin/products/{chain['id']}", json={"categoryId": rows["Chains"]["id"]}))


async def test_products_may_share_a_name(admin, web):
    images = [{"key": await upload(admin), "alt": "Twin ring"}]
    body = {"categoryId": await category(admin), "name": "Twin Ring", "images": images, "status": "published"}
    made = [ok(await admin.post("/admin/products", json=body), 201) for _ in range(3)]
    assert [p["slug"] for p in made] == ["twin-ring", "twin-ring-2", "twin-ring-3"]
    for p in made:  # each address opens its own piece
        assert ok(await web.get(f"/products/{p['slug']}"))["id"] == p["id"]
        ok(await admin.delete(f"/admin/products/{p['id']}"), 204)


async def test_a_photo_keeps_its_shape(admin, web):
    images = [{"key": await upload(admin), "aspectRatio": 0.56254}, {"key": await upload(admin)}]
    body = {"categoryId": await category(admin), "name": "Tall Ring", "images": images, "status": "published"}
    p = ok(await admin.post("/admin/products", json=body), 201)
    path = f"/admin/products/{p['id']}"
    ok(await admin.patch(path, json={"name": "Taller Ring"}))  # another change leaves the photos alone
    assert [i["aspectRatio"] for i in ok(await web.get("/products/tall-ring"))["images"]] == [0.5625, None]
    for wrong in (0.1, 9, "wide"):
        r = await admin.patch(path, json={"images": [{**images[0], "aspectRatio": wrong}]})
        assert list(r.json()["error"]["fields"]) == ["images[0].aspectRatio"]
    ok(await admin.delete(path), 204)


async def test_a_new_category_and_product_reach_the_website(admin, web):
    parent = ok(await admin.post("/admin/categories", json={"name": "Brooches"}), 201)
    child = ok(await admin.post("/admin/categories", json={"name": "Pins & Clips", "parentId": parent["id"]}), 201)
    assert child["slug"] == "pins-clips"
    again = ok(await admin.post("/admin/categories", json={"name": "Pins Clips", "parentId": parent["id"]}), 201)
    assert again["slug"] == "pins-clips-2"
    # a category cannot sit inside its own child
    assert (await admin.patch(f"/admin/categories/{parent['id']}", json={"parentId": child["id"]})).status_code == 400

    body = {"categoryId": child["id"], "name": "Leaf Pin", "pricePaise": 1000000}
    product = ok(await admin.post("/admin/products", json=body), 201)
    path = f"/admin/products/{product['id']}"
    assert (product["slug"], product["status"]) == ("leaf-pin", "draft")
    assert (await web.get("/products/leaf-pin")).status_code == 404
    r = await admin.patch(path, json={"status": "published"})
    assert r.json()["error"]["fields"] == {"images": "Add at least one photo before publishing"}

    images = [{"key": await upload(admin), "alt": "Leaf pin"}]
    ok(await admin.patch(path, json={"images": images, "status": "published", "isNewArrival": True}))
    assert (await admin.delete(f"/admin/categories/{child['id']}")).json()["error"]["code"] == "IN_USE"
    page = ok(await web.get("/products", params={"category": "brooches/pins-clips"}))
    assert [p["name"] for p in page["items"]] == ["Leaf Pin"]
    rail = next(s for s in ok(await web.get("/homepage")) if s["type"] == "product_rail")
    assert rail["products"][0]["name"] == "Leaf Pin"
    assert "Brooches" in [m["label"] for m in ok(await web.get("/site"))["menu"]]

    # an offer, then sizes with their own price
    ok(await admin.patch(path, json={"salePricePaise": 700000}))
    detail = ok(await web.get("/products/leaf-pin"))
    assert (detail["pricePaise"], detail["offerPercent"], detail["available"]) == (700000, 30, False)
    sizes = [{"size": "S", "quantity": 0}, {"size": "L", "quantity": 3, "pricePaise": 1200000}]
    saved = ok(await admin.patch(path, json={"sizes": sizes}))
    assert saved["quantity"] == 3 and saved["images"][0]["key"] == images[0]["key"]
    assert saved["weightGrams"] == 100 and ok(await admin.patch(path, json={"weightGrams": 85}))["weightGrams"] == 85
    detail = ok(await web.get("/products/leaf-pin"))
    assert [(s["available"], s["pricePaise"]) for s in detail["sizes"]] == [(False, 700000), (True, 1200000)]
    assert detail["hasMorePrices"] and detail["available"]
    assert "weightGrams" not in detail  # only for the admin

    # a new name keeps the web address
    assert ok(await admin.patch(path, json={"name": "Fern Pin"}))["slug"] == "leaf-pin"
    ok(await admin.patch(path, json={"salePricePaise": None}))
    assert ok(await web.get("/products/leaf-pin"))["offerPercent"] is None
    ok(await admin.delete(path), 204)
    assert (await web.get("/products/leaf-pin")).status_code == 404
    assert ok(await admin.get(path))["status"] == "archived"
    ok(await admin.delete(f"/admin/categories/{again['id']}"), 204)


GOOD = {"name": "Test", "pricePaise": 100000}


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"name": ""}, "name"),
        ({"name": "x" * 201}, "name"),
        ({"pricePaise": 0}, "pricePaise"),
        ({"pricePaise": -5}, "pricePaise"),
        ({"pricePaise": 10.5}, "pricePaise"),
        ({"salePricePaise": 100000}, "salePricePaise"),
        ({"pricePaise": None, "salePricePaise": 5}, "salePricePaise"),
        ({"quantity": -1}, "quantity"),
        ({"weightGrams": 0}, "weightGrams"),
        ({"weightGrams": 30001}, "weightGrams"),
        ({"weightGrams": None}, "weightGrams"),
        ({"sizes": [{"size": "12", "quantity": 1}, {"size": "12", "quantity": 1}]}, "sizes"),
        ({"sizes": [{"size": "12"}]}, "sizes[0].quantity"),
        ({"sizes": [{"size": "12", "quantity": 1, "salePricePaise": 5}]}, "sizes[0].salePricePaise"),
        ({"occasions": ["party"]}, "occasions[0]"),
        ({"images": [{"key": "../../etc/passwd"}]}, "images[0].key"),
        ({"status": "published"}, "images"),
        ({"stone": "ruby"}, "stone"),
        ({"slug": "mine"}, "slug"),
        ({"categoryId": NOTHING}, None),
    ],
)
async def test_wrong_products_name_the_field(admin, change, field):
    r = await admin.post("/admin/products", json=GOOD | {"categoryId": await category(admin)} | change)
    assert r.status_code in (400, 404) and r.json()["error"]["field"] == field, r.text


async def test_an_edit_is_checked_against_what_is_already_saved(admin):
    body = GOOD | {"categoryId": await category(admin), "salePricePaise": 90000}
    path = f"/admin/products/{ok(await admin.post('/admin/products', json=body), 201)['id']}"
    for change, field in (
        ({"pricePaise": 80000}, "salePricePaise"),
        ({"name": None}, "name"),
    ):
        r = await admin.patch(path, json=change)
        assert (r.status_code, r.json()["error"]["field"]) == (400, field), r.text
    assert ok(await admin.get(path))["pricePaise"] == 100000


async def test_homepage_changes_stay_private_until_published(admin, web):
    hero = next(s for s in ok(await admin.get("/admin/homepage")) if s["type"] == "hero")
    path = f"/admin/homepage/{hero['id']}"
    assert hero["content"]["image"]["url"].startswith("http")
    before = hero["content"]["title"]
    ok(await admin.patch(path, json={"content": hero["content"] | {"title": "A new *title*"}}))

    def title(r):
        return next(s for s in ok(r) if s["type"] == "hero")["content"]["title"]

    assert title(await web.get("/homepage")) == before
    assert title(await admin.get("/admin/homepage/preview")) == "A new *title*"
    ok(await admin.post(f"{path}/publish"))
    assert title(await web.get("/homepage")) == "A new *title*"
    assert (await admin.post(f"{path}/publish")).status_code == 409
    for content, field in (
        ({"title": "x", "primary": {"label": "x", "url": "javascript:alert(1)"}}, "content.primary.url"),
        ({"title": ""}, "content.title"),
        ({"title": "x", "colour": "red"}, "content.colour"),
    ):
        r = await admin.patch(path, json={"content": content})
        assert (r.status_code, r.json()["error"]["field"]) == (400, field), r.text


async def test_a_section_can_be_tried_without_saving(admin, web):
    before = ok(await admin.get("/admin/homepage"))
    rail = {"type": "product_rail", "content": {"title": "Just in", "limit": 2}}
    shown = ok(await admin.post("/admin/homepage/try", json=rail))
    assert shown["content"]["title"] == "Just in" and len(shown["products"]) == 2
    empty = ok(await admin.post("/admin/collections", json={"name": "Nothing yet"}), 201)
    rail["content"]["collectionId"] = empty["id"]
    assert ok(await admin.post("/admin/homepage/try", json=rail)) is None
    wrong = await admin.post("/admin/homepage/try", json={"type": "hero", "content": {"title": ""}})
    assert wrong.json()["error"]["field"] == "content.title"
    assert (await web.post("/admin/homepage/try", json=rail)).status_code == 401
    assert ok(await admin.get("/admin/homepage")) == before
    ok(await admin.delete(f"/admin/collections/{empty['id']}"), 204)


async def test_homepage_sections_can_be_added_moved_hidden_and_removed(admin, web):
    body = {"type": "ticker", "name": "Festive", "content": {"items": ["Diwali hours"]}}
    new = ok(await admin.post("/admin/homepage", json=body), 201)
    count = len(ok(await web.get("/homepage")))
    ok(await admin.post(f"/admin/homepage/{new['id']}/publish"))
    assert len(ok(await web.get("/homepage"))) == count + 1
    ids = [s["id"] for s in ok(await admin.get("/admin/homepage"))]
    ok(await admin.put("/admin/homepage/order", json={"ids": [new["id"], *(i for i in ids if i != new["id"])]}))
    assert ok(await web.get("/homepage"))[0]["id"] == new["id"]
    assert (await admin.put("/admin/homepage/order", json={"ids": ids[1:]})).status_code == 400
    ok(await admin.patch(f"/admin/homepage/{new['id']}", json={"isActive": False}))
    assert ok(await web.get("/homepage"))[0]["type"] == "hero"
    ok(await admin.delete(f"/admin/homepage/{new['id']}"), 204)


async def test_collections_pages_and_settings(admin, web):
    c = ok(await admin.post("/admin/collections", json={"name": "Festive"}), 201)
    ids = [p["id"] for p in ok(await web.get("/products", params={"limit": 3}))["items"]]
    ok(await admin.put(f"/admin/collections/{c['id']}/products", json={"ids": ids[::-1]}))
    shown = ok(await web.get("/products", params={"collection": "festive"}))["items"]
    assert [p["id"] for p in shown] == ids[::-1]
    assert [p["id"] for p in ok(await admin.get(f"/admin/collections/{c['id']}/products"))] == ids[::-1]
    r = await admin.put(f"/admin/collections/{c['id']}/products", json={"ids": [NOTHING]})
    assert (r.status_code, r.json()["error"]["field"]) == (400, "ids")
    ok(await admin.delete(f"/admin/collections/{c['id']}"), 204)

    p = ok(await admin.post("/admin/pages", json={"title": "Ring size guide 2", "body": "Hello"}), 201)
    assert (await web.get(f"/pages/{p['slug']}")).status_code == 404
    ok(await admin.patch(f"/admin/pages/{p['id']}", json={"status": "published"}))
    assert ok(await web.get(f"/pages/{p['slug']}"))["body"] == "Hello"
    ok(await admin.delete(f"/admin/pages/{p['id']}"), 204)

    old = ok(await admin.get("/admin/settings"))
    ok(await admin.patch("/admin/settings", json={"phone": "98000 00009"}))
    assert ok(await web.get("/site"))["settings"]["phone"] == "+919800000009"
    assert (await admin.patch("/admin/settings", json={"email": "nope"})).json()["error"]["field"] == "email"
    ok(await admin.patch("/admin/settings", json={"materialText": "Steel.\n\nNo gold."}))
    assert ok(await web.get("/site"))["settings"]["materialText"] == "Steel.\n\nNo gold."
    ok(await admin.patch("/admin/settings", json={"phone": old["phone"], "materialText": old["materialText"]}))


async def test_every_admin_address_needs_an_admin(web, new_client, codes):
    from app.main import app

    customer = new_client()
    await customer.post("/auth/code", json={"contact": "sly@example.com"})
    ok(await customer.post("/auth/login/code", json={"contact": "sly@example.com", "code": codes["sly@example.com"]}))
    checked = 0
    for path, methods in app.openapi()["paths"].items():
        if "/admin/" in path:
            for method in methods:
                url = path.removeprefix("/api/v1").replace("{id}", NOTHING)
                assert (await web.request(method, url, json={})).status_code == 401, url
                assert (await customer.request(method, url, json={})).status_code == 403, url
                checked += 1
    assert checked > 30


async def test_people(admin, new_client, codes):
    me = ok(await admin.get("/account"))
    assert (await admin.patch(f"/admin/users/{me['id']}", json={"isActive": False})).status_code == 400
    assert (await admin.patch(f"/admin/users/{me['id']}", json={"role": "customer"})).status_code == 400

    second = {"name": "Second", "email": "second@example.com", "password": "another-long-password"}
    assert (await admin.post("/admin/users", json=second | {"password": "short"})).status_code == 400
    user = ok(await admin.post("/admin/users", json=second), 201)
    assert "password" not in str(user).lower()
    assert (await admin.post("/admin/users", json=second)).json()["error"]["field"] == "email"
    other = new_client()
    login = {k: second[k] for k in ("email", "password")}
    ok(await other.post("/auth/login/password", json=login))
    ok(await other.get("/admin/products"))
    # admins use a password, not only a code
    await new_client().post("/auth/code", json={"contact": second["email"]})
    code = {"contact": second["email"], "code": codes[second["email"]]}
    assert (await new_client().post("/auth/login/code", json=code)).status_code == 403
    # closing an account ends its sessions at once
    ok(await admin.patch(f"/admin/users/{user['id']}", json={"isActive": False}))
    assert (await other.get("/admin/products")).status_code == 401
    assert (await other.post("/auth/login/password", json=login)).status_code == 403
    assert all(u["role"] == "admin" for u in ok(await admin.get("/admin/users?role=admin"))["items"])
    # a customer without a password cannot become an admin
    ok(await other.post("/auth/code", json={"contact": "9800000077"}), 204)
    code = {"contact": "9800000077", "code": codes["+919800000077"]}
    plain = ok(await other.post("/auth/login/code", json=code))
    r = await admin.patch(f"/admin/users/{plain['id']}", json={"role": "admin"})
    assert (r.status_code, r.json()["error"]["field"]) == (400, "password")


async def test_only_real_images_are_accepted(admin):
    where = f"/admin/categories/{await category(admin)}"
    fake = await upload(admin, b"<script>alert(1)</script>" * 10)
    assert (await admin.patch(where, json={"imageKey": fake})).status_code == 400
    missing = f"media/2026/12/{'0' * 32}.png"
    assert (await admin.patch(where, json={"imageKey": missing})).status_code == 400
    ticket = ok(await admin.post("/admin/uploads", json={"mimeType": "image/png", "sizeBytes": 10}), 201)
    assert (await admin.put(ticket["url"], content=PNG)).status_code == 400  # not the size that was agreed
    assert (await admin.put(ticket["url"].replace("size=10", "size=108"), content=PNG)).status_code == 403
    r = await admin.post("/admin/uploads", json={"mimeType": "image/svg+xml", "sizeBytes": 10})
    assert r.json()["error"]["field"] == "mimeType"


async def test_homepage_sections_have_a_colour(admin, web):
    sections = ok(await admin.get("/admin/homepage"))
    story = next(s for s in sections if s["type"] == "story")
    shown = next(s for s in ok(await web.get("/homepage")) if s["id"] == story["id"])
    assert shown["content"]["background"] == "blush"  # older sections keep the colour they had
    path = f"/admin/homepage/{story['id']}"
    r = await admin.patch(path, json={"content": story["content"] | {"background": "neon"}})
    assert list(r.json()["error"]["fields"]) == ["content.background"]
    ok(await admin.patch(path, json={"content": story["content"] | {"background": "lavender"}}))
    ok(await admin.post(f"{path}/publish"))
    shown = next(s for s in ok(await web.get("/homepage")) if s["id"] == story["id"])
    assert shown["content"]["background"] == "lavender"


async def test_a_removed_category_does_not_block_its_section(admin, web):
    grid = next(s for s in ok(await admin.get("/admin/homepage")) if s["type"] == "category_grid")
    path, kept = f"/admin/homepage/{grid['id']}", grid["content"]["categoryIds"]
    gone = str(uuid.uuid4())
    ok(
        await admin.patch(
            path, json={"content": grid["content"] | {"categoryIds": [*kept, gone], "background": "sandal"}}
        )
    )
    ok(await admin.post(f"{path}/publish"))
    shown = next(s for s in ok(await web.get("/homepage")) if s["id"] == grid["id"])["content"]
    assert (shown["categoryIds"], shown["background"]) == (kept, "sandal")
    r = await admin.patch(path, json={"content": grid["content"] | {"categoryIds": [gone]}})
    assert r.json()["error"]["fields"] == {"content.categoryIds": "Choose at least one category"}
    rail = next(s for s in ok(await admin.get("/admin/homepage")) if s["type"] == "product_rail")
    r = await admin.patch(f"/admin/homepage/{rail['id']}", json={"content": rail["content"] | {"collectionId": gone}})
    assert list(r.json()["error"]["fields"]) == ["content.collectionId"]


async def test_the_admin_chooses_and_arranges_new_arrivals(admin, web):
    async def shown():
        return [p["id"] for p in ok(await web.get("/products", params={"newArrivals": True}))["items"]]

    before = [p["id"] for p in ok(await admin.get("/admin/new-arrivals"))]
    assert before == await shown() and len(before) > 1
    other = next(
        p["id"]
        for p in ok(await admin.get("/admin/products", params={"status": "published"}))["items"]
        if not p["isNewArrival"]
    )
    chosen = [before[-1], other, before[0]]
    assert ok(await admin.put("/admin/new-arrivals", json={"ids": [*chosen, chosen[0]]})) == chosen
    assert await shown() == chosen
    rail = next(
        s
        for s in ok(await web.get("/homepage"))
        if s["type"] == "product_rail" and not s["content"].get("collectionId")
    )
    assert [p["id"] for p in rail["products"]] == chosen
    assert (await admin.put("/admin/new-arrivals", json={"ids": [NOTHING]})).status_code == 400
    assert (await web.put("/admin/new-arrivals", json={"ids": []})).status_code == 401
    assert await shown() == chosen
    ok(await admin.patch(f"/admin/products/{before[1]}", json={"isNewArrival": True}))  # ticked by hand: comes first
    assert (await shown())[0] == before[1]
    ok(await admin.put("/admin/new-arrivals", json={"ids": before}))
    assert await shown() == before
