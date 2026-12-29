"""Fixed lists. Each matches an enum in the database, so adding a value needs a migration too."""

from enum import StrEnum


class UserRole(StrEnum):
    customer = "customer"
    admin = "admin"


class Metal(StrEnum):
    gold = "gold"
    silver = "silver"
    platinum = "platinum"


class Purity(StrEnum):
    k18 = "18K"
    k22 = "22K"
    s925 = "925"
    p950 = "950"


PURITIES = {
    Metal.gold: {Purity.k18, Purity.k22},
    Metal.silver: {Purity.s925},
    Metal.platinum: {Purity.p950},
}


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
    product = "product"
    call = "call"
    general = "general"


class EnquiryStatus(StrEnum):
    new = "new"
    contacted = "contacted"
    closed = "closed"


class OtpPurpose(StrEnum):
    login = "login"
    password_reset = "password_reset"  # noqa: S105
