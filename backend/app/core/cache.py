from fastapi import Response

from app.core.config import get_settings


def public_cache(response: Response) -> None:
    """Lets the CDN answer repeat visits, so most traffic never reaches the API or database."""
    s = get_settings().public_cache_seconds
    response.headers["Cache-Control"] = f"public, max-age=0, s-maxage={s}, stale-while-revalidate={s * 5}"
