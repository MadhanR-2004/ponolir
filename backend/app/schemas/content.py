import uuid
from datetime import datetime

from pydantic import Field

from app.models.enums import PublishStatus
from app.schemas.base import ApiModel, Button, Email, LongText, Out, Phone, ShortText, Text, partial


class PageIn(ApiModel):
    title: Text
    body: LongText = ""
    status: PublishStatus = PublishStatus.draft


PagePatch = partial(PageIn, "PagePatch")


class PageOut(Out):
    id: uuid.UUID
    title: str
    slug: str
    body: str
    status: PublishStatus
    updated_at: datetime


class FooterColumn(ApiModel):
    heading: Text | None = Field(default=None, description="Empty = the links go on the bottom line")
    links: list[Button] = Field(min_length=1, max_length=12)


class SettingsIn(ApiModel):
    store_name: Text
    company_name: Text
    tagline: ShortText | None = None
    phone: Phone | None = None
    email: Email | None = None
    price_note: ShortText | None = None
    trust_line: list[Text] = Field(default=[], max_length=6)
    shipping_text: LongText | None = None
    newsletter_text: ShortText | None = None
    footer_menu: list[FooterColumn] = Field(default=[], max_length=6)


SettingsPatch = partial(SettingsIn, "SettingsPatch")


class SettingsOut(Out):
    store_name: str
    company_name: str
    tagline: str | None
    phone: str | None
    email: str | None
    price_note: str | None
    trust_line: list[str]
    shipping_text: str | None
    newsletter_text: str | None
    footer_menu: list[FooterColumn]


class SiteInfo(Out):
    menu: list[Button]
    settings: SettingsOut
