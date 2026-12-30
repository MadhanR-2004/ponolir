"""The folder demo: it fills an empty shop, and saving that shop gives the same folder again."""

import json

import pytest
from conftest import URL, command, recreate
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.core import storage
from app.core.config import get_settings
from app.services.demo import FOLDER, load_demo, replace_with_demo, save_demo, what_is_here

SHOP_URL = URL.removesuffix("_test") + "_shop_test"
PRIVATE = ("users", "address", "orders", "enquiry", "newsletter_subscriber", "user_session")


@pytest.fixture
async def db():
    await recreate(SHOP_URL)
    command(["alembic", "upgrade", "head"], SHOP_URL)
    engine = create_async_engine(SHOP_URL)
    async with AsyncSession(engine) as session:
        yield session
    await engine.dispose()


async def test_the_shop_can_be_copied(db, tmp_path):
    kept = json.loads((FOLDER / "demo.json").read_text(encoding="utf-8"))
    assert not kept.keys() & set(PRIVATE)
    products, photos = await load_demo(db)
    assert products == len(kept["product"]) and photos == len(list((FOLDER / "photos").iterdir()))

    (tmp_path / "photos").mkdir()
    (tmp_path / "photos" / "old.jpg").write_bytes(b"left over")
    assert await save_demo(db, tmp_path) == (products, photos)
    assert json.loads((tmp_path / "demo.json").read_text(encoding="utf-8")) == kept
    for file in (FOLDER / "photos").iterdir():
        assert (tmp_path / "photos" / file.name).read_bytes() == file.read_bytes()
    assert not (tmp_path / "photos" / "old.jpg").exists()

    # never over a shop that is in use
    with pytest.raises(SystemExit, match="already has products"):
        await load_demo(db)
    assert await db.scalar(text("select count(*) from product")) == products


async def test_everything_is_replaced_except_the_admins(db, tmp_path, monkeypatch):
    store = storage.LocalStorage()
    store.root = tmp_path  # its own photos, because the unused ones are deleted
    monkeypatch.setattr(storage, "get_storage", lambda: store)
    await load_demo(db)
    for sql in (
        """insert into users (id, name, email, password_hash, role) values
          (gen_random_uuid(), 'Boss', 'boss@example.com', '$argon2id$x', 'admin'),
          (gen_random_uuid(), 'Buyer', 'buyer@example.com', null, 'customer')""",
        """insert into orders (id, user_id, request_key, expires_at, subtotal_paise, shipping_paise, total_paise,
          tax_paise, ship_name, ship_phone, ship_line1, ship_city, ship_state, ship_pincode)
          select gen_random_uuid(), id, gen_random_uuid(), now() + interval '30 min', 1000, 0, 1000, 29,
          'Buyer', '+919800000001', '1 Road', 'Chennai', 'Tamil Nadu', '600001' from users where role = 'customer'""",
        "update product set name = 'Changed'",
    ):
        await db.execute(text(sql))
    await db.commit()
    old = storage.new_key("image/jpeg")
    await storage.save(old, "image/jpeg", b"x")
    before = await what_is_here(db)
    assert before.endswith("products, 1 orders and 1 customers")

    for name, value in (("environment", "production"), ("storage", "s3")):
        with monkeypatch.context() as m:
            m.setattr(get_settings(), name, value)
            with pytest.raises(SystemExit, match="never on a real shop"):
                await replace_with_demo(db)
    assert await what_is_here(db) == before

    products, photos = await replace_with_demo(db)
    assert await what_is_here(db) == f"{products} products, 0 orders and 0 customers"
    assert (await db.scalars(text("select email from users"))).all() == ["boss@example.com"]
    assert await db.scalar(text("select count(*) from product where name = 'Changed'")) == 0
    assert len([f for f in tmp_path.rglob("*") if f.is_file()]) == photos and not (tmp_path / old).exists()


async def test_an_empty_shop_is_not_saved(db, tmp_path):
    with pytest.raises(SystemExit, match="no products"):
        await save_demo(db, tmp_path)
    assert not list(tmp_path.iterdir())
