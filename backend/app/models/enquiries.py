import uuid
from datetime import datetime

from sqlalchemy import BigInteger, FetchedValue
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, Created, Id, Timestamps, enum, fk
from app.models.enums import EnquiryKind, EnquiryStatus


class Enquiry(Timestamps, Base):
    __tablename__ = "enquiry"
    id: Mapped[Id]
    reference_no: Mapped[int] = mapped_column(BigInteger, server_default=FetchedValue())
    kind: Mapped[EnquiryKind] = mapped_column(enum(EnquiryKind, "enquiry_kind"))
    product_id: Mapped[uuid.UUID | None] = fk("product.id")
    size: Mapped[str | None]
    user_id: Mapped[uuid.UUID | None] = fk("users.id", "SET NULL")
    name: Mapped[str]
    phone: Mapped[str | None]
    email: Mapped[str | None]
    message: Mapped[str | None]
    preferred_at: Mapped[datetime | None]
    consent_at: Mapped[datetime]
    status: Mapped[EnquiryStatus] = mapped_column(enum(EnquiryStatus, "enquiry_status"), default=EnquiryStatus.new)


class NewsletterSubscriber(Created, Base):
    __tablename__ = "newsletter_subscriber"
    id: Mapped[Id]
    email: Mapped[str]
    consent_at: Mapped[datetime] = mapped_column(server_default=FetchedValue())
    unsubscribed_at: Mapped[datetime | None]
