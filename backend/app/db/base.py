"""Shared building blocks for the table files. Triggers, value types and rules live in migrations/versions."""

import uuid
from datetime import datetime
from typing import Annotated

from sqlalchemy import BigInteger, DateTime, FetchedValue, ForeignKey
from sqlalchemy.dialects.postgresql import ENUM
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

Id = Annotated[uuid.UUID, mapped_column(primary_key=True, default=uuid.uuid4)]
Paise = Annotated[int, mapped_column(BigInteger)]


class Base(DeclarativeBase):
    type_annotation_map = {datetime: DateTime(timezone=True)}
    __mapper_args__ = {"eager_defaults": True}  # read values the database fills in, in the same step


class Created:
    created_at: Mapped[datetime] = mapped_column(server_default=FetchedValue())


class Timestamps(Created):
    updated_at: Mapped[datetime] = mapped_column(server_default=FetchedValue(), server_onupdate=FetchedValue())


def fk(target: str, on_delete: str | None = None, **kw):
    return mapped_column(ForeignKey(target, ondelete=on_delete), **kw)


def enum(cls, name: str) -> ENUM:
    return ENUM(cls, name=name, create_type=False, values_callable=lambda e: [x.value for x in e])
