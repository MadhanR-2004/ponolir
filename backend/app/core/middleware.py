import logging
import time
import uuid

from fastapi.responses import JSONResponse
from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import get_settings
from app.core.errors import body

log = logging.getLogger("ponolir.access")


class RequestMiddleware:
    """Gives each request an id, logs it, adds safety headers, and refuses changes sent from other websites."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        started, rid, status = time.perf_counter(), uuid.uuid4().hex, 500

        async def reply(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                h = MutableHeaders(scope=message)
                h["X-Request-ID"] = rid
                h["X-Content-Type-Options"] = "nosniff"
                h["Referrer-Policy"] = "strict-origin-when-cross-origin"
                # Private by default: only routes that opt in, and only good answers, may be cached.
                if status >= 400 or "Cache-Control" not in h:
                    h["Cache-Control"] = "no-store"
            await send(message)

        origin = Headers(scope=scope).get("origin")
        if (
            scope["method"] not in ("GET", "HEAD", "OPTIONS")
            and origin
            and origin not in get_settings().allowed_origins
        ):
            await JSONResponse(body("NOT_ALLOWED", "This website may not make changes here"), 403)(
                scope, receive, reply
            )
        else:
            await self.app(scope, receive, reply)
        log.info(
            "%s %s %s %.0fms %s", scope["method"], scope["path"], status, (time.perf_counter() - started) * 1000, rid
        )
