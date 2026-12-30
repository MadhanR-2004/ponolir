"""Photos. The browser uploads straight to the store; this API only signs and checks.

S3Storage    any S3-compatible service (AWS S3, Cloudflare R2). Used on the real site.
LocalStorage a folder on this computer, for development only.
"""

import asyncio
import hashlib
import hmac
import re
import time
import uuid
from collections.abc import Iterable
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path
from typing import Protocol

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.errors import ApiError

MB = 1024 * 1024
MAX_SIZE = 15 * MB
TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif"}
KEY = re.compile(r"^media/\d{4}/\d{2}/[0-9a-f]{32}\.(jpg|png|webp|avif)$")
MIME = {ext: mime for mime, ext in TYPES.items()}


class StorageError(Exception):
    pass


class FileMissing(StorageError):
    pass


class Storage(Protocol):
    """Every method may block, so callers use the async functions below."""

    def upload_url(self, key: str, mime: str, size: int) -> str: ...
    def head(self, key: str) -> tuple[str, int, bytes]: ...
    def save(self, key: str, mime: str, data: bytes) -> None: ...
    def read(self, key: str) -> bytes: ...
    def delete(self, key: str) -> None: ...
    def older_than(self, moment: datetime) -> list[str]: ...


class S3Storage:
    def __init__(self):
        s = get_settings()
        self.bucket = s.s3_bucket
        self.client = boto3.client(
            "s3",
            region_name=s.s3_region,
            endpoint_url=s.s3_endpoint_url,
            aws_access_key_id=s.s3_access_key_id,
            aws_secret_access_key=s.s3_secret_access_key.get_secret_value() if s.s3_secret_access_key else None,
            config=Config(
                signature_version="s3v4",
                connect_timeout=3,
                read_timeout=10,
                retries={"max_attempts": 2},
                request_checksum_calculation="when_required",
            ),
        )

    def upload_url(self, key: str, mime: str, size: int) -> str:
        # Type and size are part of the signature, so a different file is refused by the storage service.
        return self.client.generate_presigned_url(
            "put_object",
            Params={"Bucket": self.bucket, "Key": key, "ContentType": mime, "ContentLength": size},
            ExpiresIn=600,
        )

    def head(self, key: str) -> tuple[str, int, bytes]:
        try:
            r = self.client.get_object(Bucket=self.bucket, Key=key, Range="bytes=0-31")
            return r["ContentType"], int(r["ContentRange"].rsplit("/", 1)[1]), r["Body"].read()
        except ClientError as e:
            missing = e.response["Error"]["Code"] in ("NoSuchKey", "404", "InvalidRange")
            raise (FileMissing if missing else StorageError)(key) from e
        except BotoCoreError as e:
            raise StorageError(key) from e

    def save(self, key: str, mime: str, data: bytes) -> None:
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=mime)

    def read(self, key: str) -> bytes:
        try:
            return self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()
        except (ClientError, BotoCoreError) as e:
            raise StorageError(key) from e

    def delete(self, key: str) -> None:
        try:
            self.client.delete_object(Bucket=self.bucket, Key=key)
        except (ClientError, BotoCoreError) as e:
            raise StorageError(key) from e

    def older_than(self, moment: datetime) -> list[str]:
        try:
            pages = self.client.get_paginator("list_objects_v2").paginate(Bucket=self.bucket, Prefix="media/")
            return [o["Key"] for page in pages for o in page.get("Contents", []) if o["LastModified"] < moment]
        except (ClientError, BotoCoreError) as e:
            raise StorageError("list") from e


class LocalStorage:
    def __init__(self):
        self.root = Path(get_settings().local_media_dir).resolve()

    def sign(self, key: str, size: int, expires: int) -> str:
        secret = get_settings().secret_key.get_secret_value().encode()
        return hmac.new(secret, f"upload:{key}:{size}:{expires}".encode(), hashlib.sha256).hexdigest()

    def upload_url(self, key: str, mime: str, size: int) -> str:
        expires = int(time.time()) + 600
        return f"{public_url(key)}?size={size}&expires={expires}&signature={self.sign(key, size, expires)}"

    def head(self, key: str) -> tuple[str, int, bytes]:
        path = self.root / key
        if not path.is_file():
            raise FileMissing(key)
        with path.open("rb") as f:
            return MIME[path.suffix[1:]], path.stat().st_size, f.read(32)

    def save(self, key: str, mime: str, data: bytes) -> None:
        path = self.root / key
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def read(self, key: str) -> bytes:
        try:
            return (self.root / key).read_bytes()
        except FileNotFoundError as e:
            raise FileMissing(key) from e

    def delete(self, key: str) -> None:
        (self.root / key).unlink(missing_ok=True)

    def older_than(self, moment: datetime) -> list[str]:
        files = [f for f in (self.root / "media").rglob("*") if f.is_file()]
        return [f.relative_to(self.root).as_posix() for f in files if f.stat().st_mtime < moment.timestamp()]


@lru_cache
def get_storage() -> Storage:
    return LocalStorage() if get_settings().storage == "local" else S3Storage()


def public_url(key: str) -> str:
    return f"{get_settings().media_base_url.rstrip('/')}/{key}"


def new_key(mime: str) -> str:
    return f"media/{datetime.now(UTC):%Y/%m}/{uuid.uuid4().hex}.{TYPES[mime]}"


def _looks_like(mime: str, head: bytes) -> bool:
    return {
        "image/jpeg": head[:3] == b"\xff\xd8\xff",
        "image/png": head[:8] == b"\x89PNG\r\n\x1a\n",
        "image/webp": head[:4] == b"RIFF" and head[8:12] == b"WEBP",
        "image/avif": head[4:8] == b"ftyp" and head[8:12] in (b"avif", b"avis", b"mif1"),
    }[mime]


async def upload_url(key: str, mime: str, size: int) -> str:
    try:
        return await run_in_threadpool(get_storage().upload_url, key, mime, size)
    except BotoCoreError as e:  # for example, no access key set
        raise ApiError(503, "Image storage is not available") from e


async def save(key: str, mime: str, data: bytes) -> None:
    await run_in_threadpool(get_storage().save, key, mime, data)


async def read(key: str) -> bytes:
    return await run_in_threadpool(get_storage().read, key)


async def delete(key: str) -> None:
    await run_in_threadpool(get_storage().delete, key)


async def older_than(moment: datetime) -> list[str]:
    return [k for k in await run_in_threadpool(get_storage().older_than, moment) if KEY.match(k)]


async def require_images(keys: Iterable[str | None]) -> None:
    """Check that newly used photos were really uploaded and really are photos."""

    async def check(key: str) -> None:
        try:
            mime, size, head = await run_in_threadpool(get_storage().head, key)
        except FileMissing as e:
            raise ApiError(400, "Upload the photo first", "image") from e
        except StorageError as e:
            raise ApiError(503, "Photo storage is not available") from e
        if mime not in TYPES or size > MAX_SIZE or not _looks_like(mime, head):
            await delete(key)
            raise ApiError(400, "This file is not a supported photo", "image")

    await asyncio.gather(*(check(k) for k in {k for k in keys if k}))
