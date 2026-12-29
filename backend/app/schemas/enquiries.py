import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal, Self

from pydantic import AwareDatetime, model_validator

from app.models.enums import EnquiryKind, EnquiryStatus
from app.schemas.base import ApiModel, Email, Message, Out, Phone, Text, bad


class EnquiryIn(ApiModel):
    kind: EnquiryKind
    product_id: uuid.UUID | None = None
    size: Text | None = None
    name: Text
    phone: Phone | None = None
    email: Email | None = None
    message: Message | None = None
    preferred_at: AwareDatetime | None = None
    consent: Literal[True]

    @model_validator(mode="after")
    def fields_agree(self) -> Self:
        if not self.phone and not self.email:
            raise bad("phone", "Give a phone number or an email address")
        if self.kind == EnquiryKind.call and not self.phone:
            raise bad("phone", "Give a phone number for the call")
        if (self.kind == EnquiryKind.product) != (self.product_id is not None):
            raise bad("productId", "A product enquiry needs a product, and other enquiries have none")
        if self.size and not self.product_id:
            raise bad("size", "A size needs a product")
        if self.preferred_at:
            now = datetime.now(UTC)
            if not now < self.preferred_at < now + timedelta(days=90):
                raise bad("preferredAt", "Choose a time in the next 90 days")
        return self


class EnquiryReceipt(Out):
    reference_no: int


class EnquiryOut(Out):
    id: uuid.UUID
    reference_no: int
    kind: EnquiryKind
    product_name: str | None
    product_slug: str | None
    size: str | None
    name: str
    phone: str | None
    email: str | None
    message: str | None
    preferred_at: datetime | None
    status: EnquiryStatus
    created_at: datetime


class EnquiryPatch(ApiModel):
    status: EnquiryStatus


class NewsletterIn(ApiModel):
    email: Email


class SubscriberOut(Out):
    email: str
    consent_at: datetime
    unsubscribed_at: datetime | None
