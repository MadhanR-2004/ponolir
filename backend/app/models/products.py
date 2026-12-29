import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Numeric
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, Id, Paise, Timestamps, enum, fk
from app.models.enums import ImageRole, Metal, Occasion, PublishStatus, Purity


class Category(Timestamps, Base):
    __tablename__ = "category"
    id: Mapped[Id]
    parent_id: Mapped[uuid.UUID | None] = fk("category.id")
    name: Mapped[str]
    slug: Mapped[str]
    description: Mapped[str | None]
    image_key: Mapped[str | None]
    image_alt: Mapped[str | None]
    sort_order: Mapped[int] = mapped_column(default=0)
    is_active: Mapped[bool] = mapped_column(default=True)


class Product(Timestamps, Base):
    __tablename__ = "product"  # the "search" column is filled by the database and only used in queries
    id: Mapped[Id]
    name: Mapped[str]
    slug: Mapped[str]
    category_id: Mapped[uuid.UUID] = fk("category.id")
    short_description: Mapped[str | None]
    description: Mapped[str | None]
    care_notes: Mapped[str | None]
    status: Mapped[PublishStatus] = mapped_column(enum(PublishStatus, "publish_status"), default=PublishStatus.draft)
    metal: Mapped[Metal] = mapped_column(enum(Metal, "metal"))
    purity: Mapped[Purity | None] = mapped_column(enum(Purity, "purity"))
    metal_colour: Mapped[str | None]
    gross_weight_g: Mapped[Decimal | None] = mapped_column(Numeric(9, 3))
    net_weight_g: Mapped[Decimal | None] = mapped_column(Numeric(9, 3))
    sizes: Mapped[list[dict]] = mapped_column(JSONB, default=list)
    quantity: Mapped[int] = mapped_column(default=0)
    price_paise: Mapped[Paise | None]
    sale_price_paise: Mapped[Paise | None]
    sale_ends_at: Mapped[datetime | None]
    is_new_arrival: Mapped[bool] = mapped_column(default=False)
    occasions: Mapped[list[Occasion]] = mapped_column(ARRAY(enum(Occasion, "occasion")), default=list)
    design_code: Mapped[str | None]


class ProductImage(Timestamps, Base):
    __tablename__ = "product_image"
    id: Mapped[Id]
    product_id: Mapped[uuid.UUID] = fk("product.id", "CASCADE")
    image_key: Mapped[str]
    image_alt: Mapped[str]
    role: Mapped[ImageRole] = mapped_column(enum(ImageRole, "image_role"), default=ImageRole.gallery)
    caption: Mapped[str | None]
    sort_order: Mapped[int] = mapped_column(default=0)


class Collection(Timestamps, Base):
    __tablename__ = "collection"
    id: Mapped[Id]
    name: Mapped[str]
    slug: Mapped[str]
    description: Mapped[str | None]
    image_key: Mapped[str | None]
    image_alt: Mapped[str | None]
    sort_order: Mapped[int] = mapped_column(default=0)
    is_active: Mapped[bool] = mapped_column(default=True)


class CollectionProduct(Base):
    __tablename__ = "collection_product"
    collection_id: Mapped[uuid.UUID] = fk("collection.id", "CASCADE", primary_key=True)
    product_id: Mapped[uuid.UUID] = fk("product.id", "CASCADE", primary_key=True)
    sort_order: Mapped[int] = mapped_column(default=0)
