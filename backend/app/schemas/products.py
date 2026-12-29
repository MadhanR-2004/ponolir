import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Self

from pydantic import AwareDatetime, Field, StringConstraints, computed_field, model_validator

from app.models.enums import PURITIES, ImageRole, Metal, Occasion, PublishStatus, Purity
from app.schemas.base import (
    ApiModel,
    Image,
    ImageKey,
    LongText,
    Money,
    Out,
    ShortText,
    Slug,
    SortOrder,
    Stock,
    Text,
    Weight,
    bad,
    image,
    partial,
)

SizeName = Annotated[str, StringConstraints(min_length=1, max_length=40, pattern=r"^[^\x00-\x1f\x7f]*$")]
DesignCode = Annotated[str, StringConstraints(to_upper=True, max_length=60, pattern=r"^[A-Za-z0-9][A-Za-z0-9-]*$")]


# ---- what the admin sends
class SizeIn(ApiModel):
    size: SizeName
    quantity: Stock
    price_paise: Money | None = Field(default=None, description="Only when this size has its own price")
    sale_price_paise: Money | None = None

    @model_validator(mode="after")
    def offer_is_lower(self) -> Self:
        if self.sale_price_paise and (not self.price_paise or self.sale_price_paise >= self.price_paise):
            raise bad("salePricePaise", "The offer price of a size must be lower than its own price")
        return self


class ProductImageIn(ApiModel):
    key: ImageKey
    alt: ShortText = ""
    role: ImageRole = ImageRole.gallery
    caption: ShortText | None = None


class ProductIn(ApiModel):
    name: Text
    category_id: uuid.UUID
    short_description: ShortText | None = None
    description: LongText | None = None
    care_notes: LongText | None = None
    status: PublishStatus = PublishStatus.draft
    metal: Metal
    purity: Purity | None = None
    metal_colour: Text | None = None
    gross_weight_g: Weight | None = None
    net_weight_g: Weight | None = None
    sizes: list[SizeIn] = Field(default=[], max_length=50)
    quantity: Stock = Field(default=0, description="Added up automatically when there are sizes")
    price_paise: Money | None = Field(default=None, description="Empty = price on request")
    sale_price_paise: Money | None = Field(default=None, description="Filled = on offer")
    sale_ends_at: AwareDatetime | None = None
    is_new_arrival: bool = False
    occasions: list[Occasion] = Field(default=[], max_length=20)
    design_code: DesignCode | None = Field(default=None, description="The same for one design in several metals")
    images: list[ProductImageIn] = Field(default=[], max_length=20, description="In the order they are shown")

    @model_validator(mode="after")
    def fields_agree(self) -> Self:
        if self.purity and self.purity not in PURITIES[self.metal]:
            raise bad("purity", f"{self.purity} is not a purity of {self.metal}")
        if self.gross_weight_g and self.net_weight_g and self.net_weight_g > self.gross_weight_g:
            raise bad("netWeightG", "The net weight cannot be more than the gross weight")
        if self.sale_price_paise and (not self.price_paise or self.sale_price_paise >= self.price_paise):
            raise bad("salePricePaise", "The offer price must be lower than the price")
        if self.price_paise is None and any(s.price_paise for s in self.sizes):
            raise bad("pricePaise", "Give the product a price before giving a size its own price")
        names = [s.size.lower() for s in self.sizes]
        if len(names) != len(set(names)):
            raise bad("sizes", "The same size is listed twice")
        if len({i.key for i in self.images}) != len(self.images):
            raise bad("images", "The same photo is listed twice")
        if self.status == PublishStatus.published and not any(i.role == ImageRole.gallery for i in self.images):
            raise bad("images", "Add at least one photo before publishing")
        if self.sizes:
            self.quantity = sum(s.quantity for s in self.sizes)
        self.occasions = list(dict.fromkeys(self.occasions))
        return self


ProductPatch = partial(ProductIn, "ProductPatch")


class CategoryIn(ApiModel):
    name: Text
    parent_id: uuid.UUID | None = None
    description: LongText | None = None
    image_key: ImageKey | None = None
    image_alt: ShortText | None = None
    sort_order: SortOrder = 0
    is_active: bool = True


CategoryPatch = partial(CategoryIn, "CategoryPatch")


class CollectionIn(ApiModel):
    name: Text
    description: LongText | None = None
    image_key: ImageKey | None = None
    image_alt: ShortText | None = None
    sort_order: SortOrder = 0
    is_active: bool = True


CollectionPatch = partial(CollectionIn, "CollectionPatch")


# ---- what the admin reads
class ProductImageOut(Image):
    role: ImageRole
    caption: str | None


class ProductAdminOut(Out):
    id: uuid.UUID
    name: str
    slug: Slug
    category_id: uuid.UUID
    short_description: str | None
    description: str | None
    care_notes: str | None
    status: PublishStatus
    metal: Metal
    purity: Purity | None
    metal_colour: str | None
    gross_weight_g: Decimal | None
    net_weight_g: Decimal | None
    sizes: list[SizeIn]
    quantity: int
    price_paise: int | None
    sale_price_paise: int | None
    sale_ends_at: datetime | None
    is_new_arrival: bool
    occasions: list[Occasion]
    design_code: str | None
    images: list[ProductImageOut]
    created_at: datetime
    updated_at: datetime


class ProductRow(Out):
    id: uuid.UUID
    name: str
    slug: str
    category: str
    status: PublishStatus
    metal: Metal
    purity: Purity | None
    quantity: int
    price_paise: int | None
    sale_price_paise: int | None
    is_new_arrival: bool
    image: Image | None


class _WithPhoto(Out):
    image_key: str | None
    image_alt: str | None

    @computed_field
    @property
    def image(self) -> Image | None:
        return image(self.image_key, self.image_alt)


class CategoryOut(_WithPhoto):
    id: uuid.UUID
    parent_id: uuid.UUID | None
    name: str
    slug: str
    description: str | None
    sort_order: int
    is_active: bool


class CollectionOut(_WithPhoto):
    id: uuid.UUID
    name: str
    slug: str
    description: str | None
    sort_order: int
    is_active: bool


# ---- what the website reads
class CategoryNode(Out):
    id: uuid.UUID
    name: str
    path: str  # rings/daily-wear
    description: str | None
    image: Image | None
    product_count: int
    children: list["CategoryNode"] = []


class CollectionInfo(Out):
    name: str
    slug: str
    description: str | None
    image: Image | None


class ProductCard(Out):
    id: uuid.UUID
    name: str
    slug: str
    image: Image | None
    metal: Metal
    purity: Purity | None
    size: str | None  # only when there is a single size
    price_paise: int | None  # empty = "Price on request"
    list_price_paise: int | None  # price before the offer
    offer_percent: int | None
    offer_ends_at: datetime | None
    has_more_prices: bool  # true = show "From"
    is_new_arrival: bool


class SizeOut(Out):
    size: str
    available: bool
    price_paise: int | None
    list_price_paise: int | None
    offer_percent: int | None


class Crumb(Out):
    name: str
    path: str


class DesignOption(Out):
    """The same design in another metal."""

    slug: str
    metal: Metal
    purity: Purity | None


class ProductDetail(ProductCard):
    short_description: str | None
    description: str | None
    care_notes: str | None
    metal_colour: str | None
    gross_weight_g: Decimal | None
    net_weight_g: Decimal | None
    available: bool
    sizes: list[SizeOut]
    images: list[ProductImageOut]
    breadcrumb: list[Crumb]
    options: list[DesignOption]
    related: list[ProductCard]
