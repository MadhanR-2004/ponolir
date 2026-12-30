"""What each kind of homepage section may contain.
In titles, *stars* show words in italics and a new line starts a new line on the page."""

import uuid
from typing import Annotated, Any, Literal, Self

from pydantic import Field, model_validator

from app.models.enums import Occasion, SectionType
from app.schemas.base import ApiModel, Button, Image, Link, Out, ShortText, SortOrder, Text
from app.schemas.products import CategoryNode, ProductCard

Paragraph = Annotated[str, Field(max_length=1000, pattern=r"^[^\x00]*$")]
Title = Annotated[str, Field(min_length=1, max_length=300, pattern=r"^[^\x00]*$")]
Background = Literal["pearl", "blush", "sage", "lavender", "sandal"]


class VideoCard(ApiModel):
    title: Text
    length: ShortText = ""
    image: Image | None = None
    url: Link


class Heading(ApiModel):
    eyebrow: ShortText | None = None
    title: Title


class Hero(Heading):
    text: Paragraph | None = None
    primary: Button | None = None
    secondary: Button | None = None
    image: Image | None = None
    top_line: list[Text] = Field(default=[], max_length=2)
    bottom_line: list[Text] = Field(default=[], max_length=4)
    card: VideoCard | None = None


class Ticker(ApiModel):
    items: list[Text] = Field(min_length=1, max_length=20)
    dark: bool = False
    background: Background = Field(default="pearl", description="Only used when it is not dark")


class CategoryGrid(Heading):
    link: Button | None = None
    category_ids: list[uuid.UUID] = Field(min_length=1, max_length=12)
    background: Background = "sage"


class ProductRail(Heading):
    link: Button | None = None
    limit: int = Field(default=4, ge=1, le=12)
    background: Background = "pearl"
    collection_id: uuid.UUID | None = Field(default=None, description="Empty = the new arrivals chosen by the admin")


class Offers(Heading):
    link: Button | None = None
    limit: int = Field(default=4, ge=1, le=12)
    note: ShortText | None = None
    background: Background = "sandal"


class Story(Heading):
    text: Paragraph | None = None
    link: Button | None = None
    images: list[Image] = Field(default=[], max_length=2)
    background: Background = "blush"


class ImageBand(Heading):
    image: Image | None = None


class OccasionTile(ApiModel):
    occasion: Occasion
    title: Text
    link_label: Text
    image: Image | None = None


class Occasions(Heading):
    tiles: list[OccasionTile] = Field(min_length=1, max_length=3)
    background: Background = "pearl"


class Commitment(ApiModel):
    title: Text
    text: ShortText = ""


class Commitments(Heading):
    text: Paragraph | None = None
    image: Image | None = None
    items: list[Commitment] = Field(min_length=1, max_length=5)
    background: Background = "sage"


Content = Hero | Ticker | CategoryGrid | ProductRail | Offers | Story | ImageBand | Occasions | Commitments
CONTENT: dict[SectionType, type[ApiModel]] = {
    SectionType.hero: Hero,
    SectionType.ticker: Ticker,
    SectionType.category_grid: CategoryGrid,
    SectionType.product_rail: ProductRail,
    SectionType.offers: Offers,
    SectionType.story: Story,
    SectionType.image_band: ImageBand,
    SectionType.occasions: Occasions,
    SectionType.commitments: Commitments,
}


class SectionTry(ApiModel):
    type: SectionType
    content: dict[str, Any] = Field(description="Checked against the section type")


class SectionIn(SectionTry):
    name: Text
    sort_order: SortOrder = 1000
    is_active: bool = True


class SectionPatch(ApiModel):
    name: Text = None
    content: dict[str, Any] = Field(default=None, description="Saved as a draft until it is published")
    is_active: bool = None


class SectionOut(Out):
    id: uuid.UUID
    type: SectionType
    name: str
    content: dict[str, Any]
    draft_content: dict[str, Any] | None
    sort_order: int
    is_active: bool

    @model_validator(mode="after")
    def with_photo_addresses(self) -> Self:
        """The database keeps only the key of a photo; its address is added here."""
        for name in ("content", "draft_content"):
            if value := getattr(self, name):
                full = CONTENT[self.type].model_validate(value)
                setattr(self, name, full.model_dump(mode="json", by_alias=True, exclude_none=True))
        return self


# One class for each type, so the website knows exactly what every section holds.
class _Section(Out):
    id: uuid.UUID


class HeroSection(_Section):
    type: Literal[SectionType.hero]
    content: Hero


class TickerSection(_Section):
    type: Literal[SectionType.ticker]
    content: Ticker


class CategoryGridSection(_Section):
    type: Literal[SectionType.category_grid]
    content: CategoryGrid
    categories: list[CategoryNode]


class ProductRailSection(_Section):
    type: Literal[SectionType.product_rail]
    content: ProductRail
    products: list[ProductCard]


class OffersSection(_Section):
    type: Literal[SectionType.offers]
    content: Offers
    products: list[ProductCard]


class StorySection(_Section):
    type: Literal[SectionType.story]
    content: Story


class ImageBandSection(_Section):
    type: Literal[SectionType.image_band]
    content: ImageBand


class OccasionsSection(_Section):
    type: Literal[SectionType.occasions]
    content: Occasions


class CommitmentsSection(_Section):
    type: Literal[SectionType.commitments]
    content: Commitments


HomeSection = Annotated[
    HeroSection
    | TickerSection
    | CategoryGridSection
    | ProductRailSection
    | OffersSection
    | StorySection
    | ImageBandSection
    | OccasionsSection
    | CommitmentsSection,
    Field(discriminator="type"),
]
