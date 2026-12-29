import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

import app.models  # noqa: F401  (loads every table)
from app.core import errors
from app.core.config import get_settings
from app.core.middleware import RequestMiddleware
from app.core.ratelimit import get_redis
from app.db.session import DB, get_engine
from app.routes import api, local_media

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    yield
    await get_engine().dispose()
    if r := get_redis():
        await r.aclose()


def create_app() -> FastAPI:
    s = get_settings()
    docs = None if s.is_production else "/docs"
    app = FastAPI(
        title="Ponolir API",
        version="1.0.0",
        lifespan=lifespan,
        docs_url=docs,
        redoc_url=None,
        responses={"4XX": {"model": errors.ErrorBody}},
        generate_unique_id_function=lambda route: route.name,  # short names for the website's generated types
        openapi_url=None if s.is_production else "/openapi.json",
    )
    errors.install(app)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type"],
    )
    app.add_middleware(RequestMiddleware)
    app.include_router(api)
    if s.storage == "local":
        app.include_router(local_media.router)

    @app.get("/healthz", include_in_schema=False)
    async def alive() -> dict:
        return {"status": "ok"}

    @app.get("/readyz", include_in_schema=False)
    async def ready(db: DB) -> dict:
        await db.execute(text("select 1"))
        return {"status": "ok"}

    return app


app = create_app()
