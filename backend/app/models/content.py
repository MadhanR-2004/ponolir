from typing import Any

from sqlalchemy import Numeric, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, Id, Paise, Timestamps, enum
from app.models.enums import IndianState, PublishStatus, SectionType


class HomepageSection(Timestamps, Base):
    __tablename__ = "homepage_section"
    id: Mapped[Id]
    type: Mapped[SectionType] = mapped_column(enum(SectionType, "section_type"))
    name: Mapped[str]
    content: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    draft_content: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    sort_order: Mapped[int] = mapped_column(default=0)
    is_active: Mapped[bool] = mapped_column(default=True)


class ContentPage(Timestamps, Base):
    __tablename__ = "page"
    id: Mapped[Id]
    title: Mapped[str]
    slug: Mapped[str]
    body: Mapped[str] = mapped_column(default="")
    status: Mapped[PublishStatus] = mapped_column(enum(PublishStatus, "publish_status"), default=PublishStatus.draft)


class SiteSetting(Timestamps, Base):
    __tablename__ = "site_setting"
    id: Mapped[int] = mapped_column(primary_key=True, default=1)
    store_name: Mapped[str]
    company_name: Mapped[str]
    tagline: Mapped[str | None]
    phone: Mapped[str | None]
    email: Mapped[str | None]
    price_note: Mapped[str | None]
    trust_line: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    material_text: Mapped[str | None]
    shipping_text: Mapped[str | None]
    newsletter_text: Mapped[str | None]
    footer_menu: Mapped[list[dict]] = mapped_column(JSONB, default=list)
    shipping_fee_paise: Mapped[Paise] = mapped_column(default=0)
    home_state: Mapped[IndianState | None] = mapped_column(enum(IndianState, "indian_state"))
    home_shipping_fee_paise: Mapped[Paise | None]
    free_shipping_above_paise: Mapped[Paise | None]
    gst_rate: Mapped[float] = mapped_column(Numeric(4, 2, asdecimal=False), default=0)
    hsn_code: Mapped[str | None]
    gstin: Mapped[str | None]
