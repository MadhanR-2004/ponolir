"""Shared field types. Each rule is written once here and matches the type of the same name in 0001_tables.py."""

import uuid
from copy import copy
from typing import Annotated

import phonenumbers
from fastapi import Query
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    TypeAdapter,
    ValidationError,
    computed_field,
    create_model,
)
from pydantic.alias_generators import to_camel
from pydantic_core import PydanticCustomError

from app.core import storage


def bad(field: str, message: str) -> PydanticCustomError:
    """An error from a rule that involves several fields, naming the one to fix."""
    return PydanticCustomError("rule", "{message}", {"message": message, "field": field})


class ApiModel(BaseModel):
    """What we receive: camelCase in JSON, snake_case in Python. Unknown fields are refused."""

    model_config = ConfigDict(
        alias_generator=to_camel, populate_by_name=True, extra="forbid", str_strip_whitespace=True
    )


class Out(BaseModel):
    """What we send."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


def partial(model: type[ApiModel], name: str) -> type[ApiModel]:
    """The same fields and rules, all optional, for PATCH. Leaving a field out keeps its value."""
    fields = {}
    for key, info in model.model_fields.items():
        info = copy(info)
        info.default, info.default_factory = None, None
        fields[key] = (info.annotation, info)
    return create_model(name, __base__=ApiModel, **fields)


class Page[T](Out):
    items: list[T]
    total: int
    page: int
    limit: int


class Paging:
    def __init__(self, page: Annotated[int, Query(ge=1, le=1000)] = 1, limit: Annotated[int, Query(ge=1, le=100)] = 24):
        self.page, self.limit, self.offset = page, limit, (page - 1) * limit


ONE_LINE, ANY_TEXT = r"^[^\x00-\x1f\x7f]*$", r"^[^\x00]*$"
Text = Annotated[str, StringConstraints(min_length=1, max_length=200, pattern=ONE_LINE)]
ShortText = Annotated[str, StringConstraints(max_length=300, pattern=ANY_TEXT)]
LongText = Annotated[str, StringConstraints(max_length=20_000, pattern=ANY_TEXT)]
Message = Annotated[str, StringConstraints(max_length=2000, pattern=ANY_TEXT)]
Slug = Annotated[str, StringConstraints(max_length=120, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")]
CategoryPath = Annotated[str, StringConstraints(max_length=500, pattern=r"^[a-z0-9-]+(/[a-z0-9-]+)*$")]
Link = Annotated[
    str,
    StringConstraints(
        max_length=500, pattern=r"^(/([^/\\\x00-\x1f][^\x00-\x1f]*)?|https://\S+|mailto:\S+|tel:\S+|#\S*)$"
    ),
]
ImageKey = Annotated[
    str, StringConstraints(pattern=r"^media/[0-9]{4}/[0-9]{2}/[0-9a-f]{32}\.(jpg|png|webp|avif)$", max_length=60)
]
AspectRatio = Annotated[float, Field(ge=0.4, le=3), AfterValidator(lambda v: round(v, 4))]  # width / height
Money = Annotated[int, Field(ge=1, le=10**12)]
MoneyOrZero = Annotated[int, Field(ge=0, le=10**12)]
Stock = Annotated[int, Field(ge=0, le=1_000_000)]
Grams = Annotated[int, Field(ge=1, le=30_000)]
SortOrder = Annotated[int, Field(ge=0, le=100_000)]
Email = Annotated[EmailStr, Field(max_length=254), AfterValidator(str.lower)]
OtpCode = Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]


def _phone(value: str) -> str:
    """'98000 00001' -> '+919800000001'. Numbers without a country code are read as Indian."""
    try:
        n = phonenumbers.parse(value, "IN")
    except phonenumbers.NumberParseException:
        n = None
    if n is None or not phonenumbers.is_valid_number(n):
        raise ValueError("Enter a valid phone number")
    return phonenumbers.format_number(n, phonenumbers.PhoneNumberFormat.E164)


Phone = Annotated[str, StringConstraints(min_length=7, max_length=30), AfterValidator(_phone)]
_email = TypeAdapter(Email)


def _contact(value: str) -> str:
    if "@" not in value:
        return _phone(value)
    try:
        return _email.validate_python(value)
    except ValidationError as e:
        raise ValueError("Enter a valid email address") from e


Contact = Annotated[str, StringConstraints(min_length=5, max_length=254), AfterValidator(_contact)]


class Ids(ApiModel):
    ids: list[uuid.UUID] = Field(max_length=200)


class Button(ApiModel):
    label: Text
    url: Link


class Image(BaseModel):
    """A stored photo. We receive its key and description, and send its address too."""

    model_config = ConfigDict(
        alias_generator=to_camel, populate_by_name=True, extra="ignore", str_strip_whitespace=True
    )
    key: ImageKey
    alt: ShortText = ""

    @computed_field
    @property
    def url(self) -> str:
        return storage.public_url(self.key)


def image(key: str | None, alt: str | None) -> Image | None:
    return Image(key=key, alt=alt or "") if key else None
