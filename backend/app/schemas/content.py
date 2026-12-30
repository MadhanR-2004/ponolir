import uuid
from datetime import datetime
from typing import Annotated, Self

from pydantic import AfterValidator, Field, StringConstraints, model_validator

from app.models.enums import IndianState, PublishStatus
from app.schemas.base import (
    ApiModel,
    Button,
    Email,
    LongText,
    Money,
    MoneyOrZero,
    Out,
    Phone,
    ShortText,
    Text,
    bad,
    partial,
)

GstRate = Annotated[float, Field(ge=0, le=99), AfterValidator(lambda v: round(v, 2))]
HsnCode = Annotated[str, StringConstraints(pattern=r"^[0-9]{4,8}$")]
Gstin = Annotated[str, StringConstraints(to_upper=True, pattern=r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$")]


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
    material_text: LongText | None = None
    shipping_text: LongText | None = None
    newsletter_text: ShortText | None = None
    footer_menu: list[FooterColumn] = Field(default=[], max_length=6)
    shipping_fee_paise: MoneyOrZero = Field(default=0, description="For every state, or for all but the home state")
    home_state: IndianState | None = Field(default=None, description="Filled = this state has its own shipping price")
    home_shipping_fee_paise: MoneyOrZero | None = None
    free_shipping_above_paise: Money | None = None
    gst_rate: GstRate = 0
    hsn_code: HsnCode | None = None
    gstin: Gstin | None = None

    @model_validator(mode="after")
    def home_price_is_complete(self) -> Self:
        if self.home_state and self.home_shipping_fee_paise is None:
            raise bad("homeShippingFeePaise", "Write the shipping price inside this state")
        if self.home_shipping_fee_paise is not None and not self.home_state:
            raise bad("homeState", "Choose the state this shipping price is for")
        return self


SettingsPatch = partial(SettingsIn, "SettingsPatch")


class SettingsOut(Out):
    store_name: str
    company_name: str
    tagline: str | None
    phone: str | None
    email: str | None
    price_note: str | None
    trust_line: list[str]
    material_text: str | None
    shipping_text: str | None
    newsletter_text: str | None
    footer_menu: list[FooterColumn]
    shipping_fee_paise: int
    home_state: IndianState | None
    home_shipping_fee_paise: int | None
    free_shipping_above_paise: int | None
    gst_rate: float
    hsn_code: str | None
    gstin: str | None


class SiteInfo(Out):
    menu: list[Button]
    settings: SettingsOut
