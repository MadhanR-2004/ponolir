import uuid
from datetime import datetime
from typing import Annotated, Self

from pydantic import Field, model_validator

from app.models.enums import OtpPurpose, UserRole
from app.schemas.base import ApiModel, Contact, Email, OtpCode, Out, Phone, Text, bad

Password = Annotated[str, Field(min_length=10, max_length=128)]
AdminPassword = Annotated[str, Field(min_length=12, max_length=128)]


class CodeRequest(ApiModel):
    contact: Contact = Field(description="Mobile number or email address")
    purpose: OtpPurpose = OtpPurpose.login

    @model_validator(mode="after")
    def password_needs_email(self) -> Self:
        if self.purpose == OtpPurpose.password_reset and "@" not in self.contact:
            raise bad("contact", "Use your email address for a password")
        return self


class CodeLogin(ApiModel):
    contact: Contact
    code: OtpCode


class PasswordLogin(ApiModel):
    email: Email
    password: str = Field(min_length=1, max_length=128)


class PasswordSet(ApiModel):
    """Used both to create an account with a password and to reset a forgotten one."""

    email: Email
    code: OtpCode
    password: Password
    name: Text | None = None


class ProfilePatch(ApiModel):
    name: Text | None = None


class UserOut(Out):
    id: uuid.UUID
    role: UserRole
    name: str | None
    email: str | None
    phone: str | None


class UserRow(UserOut):
    is_active: bool
    last_login_at: datetime | None
    created_at: datetime


class AdminIn(ApiModel):
    """A new admin."""

    name: Text
    email: Email
    phone: Phone | None = None
    password: AdminPassword


class UserPatch(ApiModel):
    name: Text = None
    role: UserRole = None
    is_active: bool = None
    password: AdminPassword = None
