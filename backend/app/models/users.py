import uuid
from datetime import datetime

from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, Created, Id, Timestamps, enum, fk
from app.models.enums import OtpPurpose, UserRole


class User(Timestamps, Base):
    __tablename__ = "users"
    id: Mapped[Id]
    role: Mapped[UserRole] = mapped_column(enum(UserRole, "user_role"), default=UserRole.customer)
    name: Mapped[str | None]
    email: Mapped[str | None]
    email_verified_at: Mapped[datetime | None]
    phone: Mapped[str | None]
    phone_verified_at: Mapped[datetime | None]
    password_hash: Mapped[str | None]
    is_active: Mapped[bool] = mapped_column(default=True)
    last_login_at: Mapped[datetime | None]


class UserSession(Created, Base):
    __tablename__ = "user_session"
    id: Mapped[Id]
    user_id: Mapped[uuid.UUID] = fk("users.id", "CASCADE")
    token_hash: Mapped[str]
    expires_at: Mapped[datetime]


class LoginOtp(Created, Base):
    __tablename__ = "login_otp"
    id: Mapped[Id]
    destination: Mapped[str]
    purpose: Mapped[OtpPurpose] = mapped_column(enum(OtpPurpose, "otp_purpose"))
    code_hash: Mapped[str]
    attempts: Mapped[int] = mapped_column(default=0)
    expires_at: Mapped[datetime]
    used_at: Mapped[datetime | None]


class WishlistItem(Created, Base):
    __tablename__ = "wishlist_item"
    user_id: Mapped[uuid.UUID] = fk("users.id", "CASCADE", primary_key=True)
    product_id: Mapped[uuid.UUID] = fk("product.id", "CASCADE", primary_key=True)
