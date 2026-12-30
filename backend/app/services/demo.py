"""Copies the shop to the folder demo and back: products, photos, homepage, pages and settings.
Customers, orders, messages and passwords are never part of it, because the folder is kept in git."""

import json
import re
from pathlib import Path

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import storage
from app.core.config import get_settings
from app.core.security import utcnow
from app.db.base import Base
from app.models.products import Product

FOLDER = Path(__file__).parents[2] / "demo"
# In the order they are filled, so that every link finds its row
TABLES = {
    "category": "parent_id nulls first, sort_order, id",
    "product": "created_at, id",
    "product_image": "product_id, sort_order, id",
    "collection": "sort_order, id",
    "collection_product": "collection_id, sort_order, product_id",
    "homepage_section": "sort_order, id",
    "page": "slug",
    "site_setting": "id",
}
PHOTO = re.compile(storage.KEY.pattern.strip("^$"))


def _columns(table: str) -> list[str]:
    return [c.name for c in Base.metadata.tables[table].columns if c.name != "updated_at"]


def _photos(rows: str) -> dict[str, str]:
    """Every photo that is mentioned, with its file name in the folder."""
    return {m[0]: m[0].rsplit("/", 1)[1] for m in PHOTO.finditer(rows)}


async def save_demo(db: AsyncSession, folder: Path = FOLDER) -> tuple[int, int]:
    shop = {}
    for table, order in TABLES.items():
        rows = await db.scalars(text(f"select to_jsonb(t) from {table} t order by {order}"))  # noqa: S608  (our own names)
        shop[table] = [{c: row[c] for c in _columns(table)} for row in rows]
    if not shop["product"]:
        raise SystemExit("This shop has no products, so nothing was saved")
    words = json.dumps(shop, indent=1, ensure_ascii=False)
    photos = _photos(words)
    files = {name: await storage.read(key) for key, name in photos.items()}

    (folder / "photos").mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        (folder / "photos" / name).write_bytes(data)
    for old in (folder / "photos").iterdir():
        if old.name not in files:
            old.unlink()
    (folder / "demo.json").write_text(words + "\n", encoding="utf-8")
    return len(shop["product"]), len(photos)


async def what_is_here(db: AsyncSession) -> str:
    """For the question that is asked before everything is deleted."""
    count = """select (select count(*) from product), (select count(*) from orders),
      (select count(*) from users where role = 'customer')"""
    products, orders, customers = (await db.execute(text(count))).one()
    return f"{products} products, {orders} orders and {customers} customers"


async def replace_with_demo(db: AsyncSession, folder: Path = FOLDER) -> tuple[int, int]:
    """Deletes everything except the admins, their sign-ins included, and fills the shop from the folder."""
    s = get_settings()
    if s.is_production or s.storage != "local":
        raise SystemExit("This works only on your own computer, never on a real shop")
    tables = ", ".join(t for t in Base.metadata.tables if t not in ("users", "user_session"))
    await db.execute(text(f"truncate {tables}"))
    await db.execute(text("delete from users where role = 'customer'"))
    done = await load_demo(db, folder)  # commits, so a problem before this point changes nothing
    wanted = _photos((folder / "demo.json").read_text(encoding="utf-8"))
    for key in await storage.older_than(utcnow()):
        if key not in wanted:
            await storage.delete(key)
    return done


async def load_demo(db: AsyncSession, folder: Path = FOLDER) -> tuple[int, int]:
    if await db.scalar(select(func.count()).select_from(Product)):
        raise SystemExit("This shop already has products, so nothing was added")
    words = (folder / "demo.json").read_text(encoding="utf-8")
    shop, photos = json.loads(words), _photos(words)
    for key, name in photos.items():
        await storage.save(key, storage.MIME[key.rsplit(".", 1)[1]], (folder / "photos" / name).read_bytes())

    for table in reversed(TABLES):  # the starting categories, homepage and settings make room
        await db.execute(text(f"delete from {table}"))  # noqa: S608
    for table in TABLES:
        if rows := shop[table]:
            # Columns that did not exist yet when the folder was saved keep their usual value.
            names = ", ".join(c for c in _columns(table) if c in rows[0])
            sql = f"insert into {table} ({names}) select {names} from jsonb_populate_recordset(null::{table}, :rows)"  # noqa: S608
            await db.execute(text(sql), {"rows": json.dumps(rows)})
    await db.commit()
    return len(shop["product"]), len(photos)
