"""Stands in for S3 on a developer's computer. main.py adds these routes only when PONOLIR_STORAGE=local."""

import hmac
import time

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse

from app.core import storage
from app.core.errors import ApiError, not_found

router = APIRouter(prefix="/local-media", include_in_schema=False)


@router.get("/{key:path}")
def read(key: str) -> FileResponse:
    path = storage.get_storage().root / key
    if not storage.KEY.match(key) or not path.is_file():
        raise not_found("File")
    return FileResponse(path, headers={"Cache-Control": "public, max-age=86400"})


@router.put("/{key:path}")
async def write(key: str, size: int, expires: int, signature: str, request: Request) -> dict:
    good = hmac.compare_digest(signature, storage.get_storage().sign(key, size, expires))
    if not good or expires < time.time() or not storage.KEY.match(key):
        raise ApiError(403, "This upload address is not valid")
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > size:
            break
    if len(data) != size:
        raise ApiError(400, "The file size does not match")
    await storage.save(key, "", bytes(data))
    return {}
