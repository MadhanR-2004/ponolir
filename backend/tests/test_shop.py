import pytest


async def get(web, path, **params):
    r = await web.get(path, params=params)
    assert r.status_code == 200, r.text
    return r.json()


async def test_empty_categories_stay_off_the_menu_and_homepage(web):
    assert next(c for c in await get(web, "/categories") if c["path"] == "footwear")["children"][0]["name"] == "Anklets"
    grid = next(s for s in await get(web, "/homepage") if s["type"] == "category_grid")
    assert len(grid["content"]["categoryIds"]) == 5
    assert [c["path"] for c in grid["categories"]] == ["rings", "earrings", "neckwear", "wristwear"]


async def test_categories_are_nested_and_counted(web):
    rings = next(c for c in await get(web, "/categories") if c["path"] == "rings")
    assert {c["path"] for c in rings["children"]} >= {"rings/engagement", "rings/daily-wear"}
    assert rings["productCount"] == sum(c["productCount"] for c in rings["children"]) == 9
    assert rings["image"]["url"].startswith("http")


async def test_product_list_filters_sort_and_pages(web):
    page = await get(web, "/products", category="earrings", limit=12)
    assert (page["total"], len(page["items"])) == (15, 12)
    assert len((await get(web, "/products", category="earrings", limit=12, page=2))["items"]) == 3
    beyond = await get(web, "/products", category="earrings", page=9)
    assert (beyond["total"], beyond["items"]) == (15, [])
    assert (await get(web, "/products", category="earrings/hoops"))["total"] == 5

    gold = await get(web, "/products", category="earrings", metal="gold", purity="18K", maxPrice=3000000)
    assert {p["name"] for p in gold["items"]} == {
        "Petal Stud", "Thread Hoop Small", "Thread Hoop Medium", "Bead Stud", "Half-moon Stud",
    }  # fmt: skip
    prices = [p["pricePaise"] for p in (await get(web, "/products", category="earrings", sort="price_asc"))["items"]]
    known = [p for p in prices if p is not None]
    assert known == sorted(known) and None not in prices[: len(known)]


@pytest.mark.parametrize(
    ("params", "field"),
    [
        ({"metal": "tin"}, "metal[0]"),
        ({"purity": "14K"}, "purity[0]"),
        ({"minPrice": -1}, "minPrice"),
        ({"minPrice": 5, "maxPrice": 4}, "minPrice"),
        ({"sort": "random"}, "sort"),
        ({"sort": "relevance"}, "sort"),
        ({"category": "Rings/../x"}, "category"),
        ({"q": "a"}, "q"),
        ({"page": 0}, "page"),
        ({"limit": 1000}, "limit"),
    ],
)
async def test_wrong_filters_name_the_field(web, params, field):
    r = await web.get("/products", params=params)
    assert (r.status_code, r.json()["error"]["field"]) == (400, field), r.text


async def test_unknown_addresses(web):
    for path in ("/products/none", "/collections/none", "/pages/none", "/pages/privacy", "/products?category=nothing"):
        assert (await web.get(path)).json()["error"]["code"] == "NOT_FOUND", path


@pytest.mark.parametrize(("q", "name"), [("petal", "Petal Ring"), ("jhumk", "Shalini Jhumka"), ("50%_x", None)])
async def test_search(web, q, name):
    names = [p["name"] for p in (await get(web, "/products", q=q))["items"]]
    assert name in names if name else names == []


async def test_offers_and_new_arrivals(web):
    offers = {p["name"]: p for p in (await get(web, "/products", onOffer=True))["items"]}
    ring = offers["Shalini Trio Ring"]
    assert (ring["pricePaise"], ring["listPricePaise"], ring["offerPercent"]) == (3072000, 3840000, 20)
    assert ring["offerEndsAt"] and set(offers) == {
        "Shalini Trio Ring", "Amber Drop Earring", "Shalini Jhumka", "Petal Ring",
    }  # fmt: skip
    new = await get(web, "/products", newArrivals=True)
    assert new["total"] == 4 and all(p["isNewArrival"] for p in new["items"])


async def test_product_page(web):
    p = await get(web, "/products/petal-ring")
    assert [c["path"] for c in p["breadcrumb"]] == ["rings", "rings/daily-wear"]
    assert len(p["sizes"]) == 7 and any(not s["available"] for s in p["sizes"])
    assert {(o["metal"], o["purity"]) for o in p["options"]} == {("gold", "18K"), ("gold", "22K"), ("silver", "925")}
    assert [i["role"] for i in p["images"]].count("worn") == 1
    assert len(p["related"]) == 4 and "petal-ring" not in [r["slug"] for r in p["related"]]


async def test_homepage(web):
    r = await web.get("/homepage")
    sections = r.json()
    assert "s-maxage" in r.headers["cache-control"]
    assert [s["type"] for s in sections] == [
        "hero", "ticker", "category_grid", "product_rail", "story", "image_band",
        "product_rail", "offers", "occasions", "commitments", "ticker",
    ]  # fmt: skip
    rails = [s for s in sections if s["type"] == "product_rail"]
    assert [p["name"] for p in rails[0]["products"]] == [
        "Shalini Trio Ring", "Amber Drop Earring", "Daisy Pendant", "Stone-Set Trio",
    ]  # fmt: skip
    assert [p["name"] for p in rails[1]["products"]][:2] == ["Petal Ring", "Thread Hoop"]
    assert [p["offerPercent"] for p in next(s for s in sections if s["type"] == "offers")["products"]] == [
        20, 15, 25, 10,
    ]  # fmt: skip
    assert all(t["image"]["url"] for t in next(s for s in sections if s["type"] == "occasions")["content"]["tiles"])


async def test_site_menu_hides_unpublished_pages(web):
    site = await get(web, "/site")
    assert [x["label"] for x in site["menu"]] == ["Rings", "Earrings", "Neckwear", "Wristwear", "Collections"]
    urls = [x["url"] for c in site["settings"]["footerMenu"] for x in c["links"]]
    assert "/shop/rings" in urls and "/pages/privacy" not in urls  # privacy is still a draft
    for url in urls:
        if url.startswith("/pages/"):
            await get(web, url)


async def test_collections(web):
    shown = {c["slug"]: c for c in await get(web, "/collections")}["the-first-twelve"]
    first = (await get(web, "/products", collection="the-first-twelve"))["items"][0]
    assert shown["image"]["url"] == first["image"]["url"]  # it has no photo of its own
    assert (await get(web, "/collections/the-first-twelve"))["name"]
    assert (await get(web, "/products", collection="the-first-twelve"))["total"] == 12
