"""Tests run against a real PostgreSQL. Set PONOLIR_TEST_DATABASE_URL to a server where a database may be
created; the database named in it is dropped and made again on every run."""

import asyncio
import os
import subprocess
import sys

import asyncpg
import pytest
from httpx import ASGITransport, AsyncClient

URL = os.environ.get("PONOLIR_TEST_DATABASE_URL", "postgresql+asyncpg://ponolir:change-me@localhost:5432/ponolir_test")
if not URL.rsplit("/", 1)[1].endswith("_test"):
    raise SystemExit("The test database name must end in _test")

RULES_URL = URL.removesuffix("_test") + "_rules_test"  # a second one without demo products


@pytest.fixture(scope="session", autouse=True)
def database(tmp_path_factory):
    os.environ |= {
        "PONOLIR_DATABASE_URL": URL,
        "PONOLIR_SECRET_KEY": "test-" * 10,
        "PONOLIR_ENVIRONMENT": "development",
        "PONOLIR_REDIS_URL": "",
        "PONOLIR_STORAGE": "local",
        "PONOLIR_LOCAL_MEDIA_DIR": str(tmp_path_factory.mktemp("media")),
        "PONOLIR_MEDIA_BASE_URL": "http://test/local-media",
        "PONOLIR_ALLOWED_ORIGINS": '["http://shop.test"]',
    }
    from app.core.config import Settings

    Settings.model_config["env_file"] = None  # a developer's own .env must never make the tests send real emails
    asyncio.run(recreate(URL))
    asyncio.run(recreate(RULES_URL))
    command(["alembic", "upgrade", "head"], URL)
    command(["app.cli", "load-demo"], URL)
    command(["alembic", "upgrade", "head"], RULES_URL)


async def recreate(url: str) -> None:
    server, name = url.replace("+asyncpg", "").rsplit("/", 1)
    c = await asyncpg.connect(f"{server}/postgres")
    await c.execute(f'drop database if exists "{name}" with (force)')
    await c.execute(f'create database "{name}"')
    await c.close()


def command(words: list[str], url: str) -> None:
    env = os.environ | {"PONOLIR_DATABASE_URL": url}
    r = subprocess.run([sys.executable, "-m", *words], env=env, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr[-2000:]


@pytest.fixture(autouse=True)
def fresh_limits():
    from app.core import ratelimit

    ratelimit._memory.clear()


@pytest.fixture
def codes(monkeypatch):
    """Sign-in codes that would have been sent, by email or phone number."""
    from app.core.notify import DevelopmentSender

    sent = {}

    async def send_code(self, channel, destination, code):
        sent[destination] = code

    monkeypatch.setattr(DevelopmentSender, "send_code", send_code)
    return sent


@pytest.fixture
async def new_client():
    from app.main import app

    opened = []

    def make() -> AsyncClient:
        c = AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/v1")
        opened.append(c)
        return c

    yield make
    for c in opened:
        await c.aclose()


@pytest.fixture
def web(new_client):
    return new_client()


ADMIN = {"email": "admin@example.com", "password": "a-long-test-password"}


@pytest.fixture
async def admin(new_client):
    from sqlalchemy import select

    from app.db.session import get_sessionmaker
    from app.models.users import User
    from app.schemas.users import AdminIn
    from app.services.users import UserAdminService

    async with get_sessionmaker()() as db:
        if not await db.scalar(select(User).where(User.email == ADMIN["email"])):
            await UserAdminService(db).create_admin(AdminIn(name="Admin", **ADMIN))
    client = new_client()
    r = await client.post("/auth/login/password", json=ADMIN)
    assert r.status_code == 200, r.text
    return client
