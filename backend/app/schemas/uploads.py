from typing import Literal

from pydantic import Field

from app.schemas.base import ApiModel, Out


class UploadIn(ApiModel):
    mime_type: Literal["image/jpeg", "image/png", "image/webp", "image/avif"]
    size_bytes: int = Field(gt=0, le=15 * 1024 * 1024)


class UploadOut(Out):
    key: str
    url: str = Field(description="PUT the file to this address within 10 minutes, with these headers")
    headers: dict[str, str]
