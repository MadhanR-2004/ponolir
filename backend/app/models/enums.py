"""Fixed lists. Each matches an enum in the database, so adding a value needs a migration too."""

import re
from enum import StrEnum


class UserRole(StrEnum):
    customer = "customer"
    admin = "admin"


class Occasion(StrEnum):
    everyday = "everyday"
    gifting = "gifting"
    bridal = "bridal"


class PublishStatus(StrEnum):
    draft = "draft"
    published = "published"
    archived = "archived"


class ImageRole(StrEnum):
    gallery = "gallery"
    worn = "worn"


class SectionType(StrEnum):
    hero = "hero"
    ticker = "ticker"
    category_grid = "category_grid"
    product_rail = "product_rail"
    offers = "offers"
    story = "story"
    image_band = "image_band"
    occasions = "occasions"
    commitments = "commitments"


class EnquiryKind(StrEnum):
    call = "call"
    general = "general"


class EnquiryStatus(StrEnum):
    new = "new"
    contacted = "contacted"
    closed = "closed"


class OtpPurpose(StrEnum):
    login = "login"
    password_reset = "password_reset"  # noqa: S105


class OrderStatus(StrEnum):
    pending_payment = "pending_payment"
    confirmed = "confirmed"
    packed = "packed"
    shipped = "shipped"
    delivered = "delivered"
    cancelled = "cancelled"


class PaymentGateway(StrEnum):
    razorpay = "razorpay"
    test = "test"  # a pretend payment, for development only


class PaymentStatus(StrEnum):
    created = "created"
    captured = "captured"
    failed = "failed"


class RefundStatus(StrEnum):
    pending = "pending"
    processed = "processed"
    failed = "failed"


IndianState = StrEnum(
    "IndianState",
    [
        (re.sub(r"\W+", "_", name).lower(), name)
        for name in (
            "Andaman and Nicobar Islands,Andhra Pradesh,Arunachal Pradesh,Assam,Bihar,Chandigarh,Chhattisgarh,"
            "Dadra and Nagar Haveli and Daman and Diu,Delhi,Goa,Gujarat,Haryana,Himachal Pradesh,Jammu and Kashmir,"
            "Jharkhand,Karnataka,Kerala,Ladakh,Lakshadweep,Madhya Pradesh,Maharashtra,Manipur,Meghalaya,Mizoram,"
            "Nagaland,Odisha,Puducherry,Punjab,Rajasthan,Sikkim,Tamil Nadu,Telangana,Tripura,Uttar Pradesh,"
            "Uttarakhand,West Bengal"
        ).split(",")
    ],
)
