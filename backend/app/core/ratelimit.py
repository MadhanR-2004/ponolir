"""Request limits. Redis keeps the counts, so the limit is the same however many API servers run."""

import logging
import time
from functools import lru_cache

import redis.asyncio as redis
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.core.errors import ApiError

log = logging.getLogger("ponolir")
_memory: dict[str, tuple[int, float]] = {}


@lru_cache
def get_redis() -> redis.Redis | None:
    url = get_settings().redis_url
    return redis.from_url(url, socket_timeout=1, socket_connect_timeout=1) if url else None


async def _hit(key: str, seconds: int) -> int:
    r = get_redis()
    if r is None:  # development only: production refuses to start without Redis
        now = time.monotonic()
        if len(_memory) > 10_000:
            for k in [k for k, (_, end) in _memory.items() if end <= now]:
                del _memory[k]
        count, end = _memory.get(key, (0, 0.0))
        if end <= now:
            count, end = 0, now + seconds
        _memory[key] = (count + 1, end)
        return count + 1
    async with r.pipeline(transaction=True) as p:
        p.set(key, 0, ex=seconds, nx=True)
        p.incr(key)
        return (await p.execute())[1]


async def limit(name: str, who: str, times: int, seconds: int, *, strict: bool = False) -> None:
    """strict: refuse when Redis is down (sign-in). Otherwise let the request through."""
    try:
        count = await _hit(f"rl:{name}:{who}", seconds)
    except (RedisError, OSError) as e:
        log.error("rate limiter unavailable: %s", type(e).__name__)
        if strict:
            raise ApiError(503, "Please try again in a moment") from e
        return
    if count > times:
        raise ApiError(429, "Too many attempts. Please try again later", headers={"Retry-After": str(seconds)})
