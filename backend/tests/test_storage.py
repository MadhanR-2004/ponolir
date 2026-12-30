import httpx
import pytest
from moto.server import ThreadedMotoServer

from app.core import storage
from app.core.config import get_settings
from app.core.errors import ApiError


@pytest.fixture
def s3(monkeypatch):
    server = ThreadedMotoServer(ip_address="127.0.0.1", port=0)
    server.start()
    host, port = server.get_host_and_port()
    s = get_settings()
    monkeypatch.setattr(s, "s3_endpoint_url", f"http://{host}:{port}")
    monkeypatch.setattr(s, "s3_access_key_id", "test")
    monkeypatch.setattr(s, "s3_secret_access_key", type(s.secret_key)("test"))
    store = storage.S3Storage()
    where = {"LocationConstraint": s.s3_region}
    store.client.create_bucket(Bucket=s.s3_bucket, CreateBucketConfiguration=where)
    monkeypatch.setattr(storage, "get_storage", lambda: store)
    yield store
    server.stop()


async def test_s3_upload_check_and_delete(s3):
    key, png = storage.new_key("image/png"), b"\x89PNG\r\n\x1a\n" + b"0" * 100
    with pytest.raises(ApiError) as e:
        await storage.require_images([key])
    assert e.value.status == 400
    url = await storage.upload_url(key, "image/png", len(png))
    assert "content-length" in url and "content-type" in url  # both are part of the signature
    async with httpx.AsyncClient() as c:
        assert (await c.put(url, content=png, headers={"Content-Type": "image/png"})).status_code == 200
    await storage.require_images([key, None])
    await storage.save(key, "image/png", b"<html>")
    with pytest.raises(ApiError):
        await storage.require_images([key])  # not an image: refused and removed
    with pytest.raises(storage.FileMissing):
        s3.head(key)


async def test_photos_that_nothing_uses_are_removed():
    import os

    from app.core import storage
    from app.db.session import get_sessionmaker
    from app.services.tidy import remove_unused_photos

    store = storage.get_storage()
    async with get_sessionmaker()() as db:
        from sqlalchemy import text

        used = (await db.scalars(text("select image_key from product_image limit 1"))).one()
        old, new = storage.new_key("image/jpeg"), storage.new_key("image/jpeg")
        for key in (old, new):
            store.save(key, "image/jpeg", b"x")
        for key in (old, used):
            os.utime(store.root / key, (0, 0))
        assert await remove_unused_photos(db) == 1
    assert [(store.root / k).exists() for k in (old, new, used)] == [False, True, True]
