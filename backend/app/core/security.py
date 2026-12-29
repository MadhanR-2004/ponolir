import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Request, Response
from fastapi.concurrency import run_in_threadpool

from app.core.config import get_settings

_hasher = PasswordHasher()
_DUMMY = _hasher.hash(secrets.token_urlsafe(16))


def utcnow() -> datetime:
    return datetime.now(UTC)


def client_ip(request: Request) -> str:
    # Behind a proxy, run uvicorn with --proxy-headers and FORWARDED_ALLOW_IPS set to that proxy.
    return request.client.host if request.client else "unknown"


async def hash_password(password: str) -> str:
    return await run_in_threadpool(_hasher.hash, password)


async def check_password(stored: str | None, password: str) -> bool:
    """Takes the same time whether or not the account exists."""

    def verify() -> bool:
        try:
            return _hasher.verify(stored or _DUMMY, password) and stored is not None
        except (VerificationError, InvalidHashError):
            return False

    return await run_in_threadpool(verify)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def otp_hash(destination: str, purpose: str, code: str) -> str:
    key = get_settings().secret_key.get_secret_value().encode()
    return hmac.new(key, f"{purpose}:{destination}:{code}".encode(), hashlib.sha256).hexdigest()


def start_cookie(response: Response, cookie: str, lifetime: timedelta) -> tuple[str, datetime]:
    """Gives the browser a secret cookie. Returns its hash and expiry, which are all the database keeps."""
    token = secrets.token_urlsafe(32)
    response.set_cookie(
        cookie,
        token,
        max_age=int(lifetime.total_seconds()),
        httponly=True,
        samesite="lax",
        secure=get_settings().is_production,
        path="/",
    )
    return token_hash(token), utcnow() + lifetime
