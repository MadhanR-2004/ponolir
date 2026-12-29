"""Sign-in for customers and admins: a code sent to a mobile number or email, or an email and password."""

import hmac
import secrets
from datetime import timedelta

from fastapi import Response

from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.notify import get_sender
from app.core.ratelimit import limit
from app.core.security import check_password, hash_password, otp_hash, start_cookie, token_hash, utcnow
from app.crud.users import OtpRepository, UserRepository
from app.db.session import DB
from app.models.enums import OtpPurpose, UserRole
from app.models.users import User
from app.schemas.users import CodeLogin, CodeRequest, PasswordLogin, PasswordSet

COOKIE = "ponolir_session"


class AuthService:
    def __init__(self, db: DB):
        self.db, self.users, self.otps = db, UserRepository(db), OtpRepository(db)

    async def send_code(self, data: CodeRequest, ip: str) -> None:
        """The answer never says whether an account exists."""
        to, purpose = data.contact, data.purpose
        await limit("otp-send-ip", ip, 20, 3600, strict=True)
        await limit("otp-send", to, 5, 600, strict=True)
        channel = "email" if "@" in to else "phone"
        sender, code = get_sender(channel), f"{secrets.randbelow(1_000_000):06d}"
        await self.otps.remove_expired()
        await self.otps.add(
            destination=to,
            purpose=purpose,
            code_hash=otp_hash(to, purpose, code),
            expires_at=utcnow() + timedelta(minutes=get_settings().otp_minutes),
        )
        await self.db.commit()
        await sender.send_code(channel, to, code)

    async def check_code(self, destination: str, purpose: OtpPurpose, code: str) -> None:
        await limit("otp-check", destination, 15, 600, strict=True)
        otp = await self.otps.try_latest(destination, purpose)
        good = otp is not None and hmac.compare_digest(otp.code_hash, otp_hash(destination, purpose, code))
        if good:
            good = await self.otps.use(otp.id)
        await self.db.commit()  # keep the attempt count even when the code is wrong
        if not good:
            raise ApiError(400, "This code is wrong or has expired", "code", "BAD_CODE")

    async def _start(self, user: User, response: Response) -> User:
        if not user.is_active:
            raise ApiError(403, "This account is closed. Please contact us")
        s = get_settings()
        is_admin = user.role == UserRole.admin
        lifetime = timedelta(hours=s.admin_session_hours) if is_admin else timedelta(days=s.customer_session_days)
        hashed, expires = start_cookie(response, COOKIE, lifetime)
        await self.users.add_session(user.id, hashed, expires)
        user.last_login_at = utcnow()
        await self.db.commit()
        return user

    async def _find_or_create(self, contact: str) -> User:
        """Only called after the code proved that this person owns the email or number."""
        kind = "email" if "@" in contact else "phone"
        user, verified = await self.users.by_contact(contact), f"{kind}_verified_at"
        if user is None:
            return await self.users.add(**{kind: contact, verified: utcnow()})
        if getattr(user, verified) is None:
            setattr(user, verified, utcnow())
        return user

    async def code_login(self, data: CodeLogin, response: Response) -> User:
        await self.check_code(data.contact, OtpPurpose.login, data.code)
        user = await self._find_or_create(data.contact)
        if user.role == UserRole.admin:
            raise ApiError(403, "Please sign in with your email and password")
        return await self._start(user, response)

    async def password_login(self, data: PasswordLogin, ip: str, response: Response) -> User:
        await limit("login-ip", ip, 50, 900, strict=True)
        await limit("login", data.email, 10, 900, strict=True)
        user = await self.users.by_contact(data.email)
        if not await check_password(user.password_hash if user else None, data.password):
            raise ApiError(401, "Wrong email or password")
        return await self._start(user, response)

    async def set_password(self, data: PasswordSet, response: Response) -> User:
        await self.check_code(data.email, OtpPurpose.password_reset, data.code)
        user = await self._find_or_create(data.email)
        if user.role == UserRole.admin and len(data.password) < 12:
            raise ApiError(400, "An admin password needs 12 characters or more", "password")
        user.password_hash = await hash_password(data.password)
        user.name = user.name or data.name
        await self.users.end_all_sessions(user.id)  # sign out everywhere else
        return await self._start(user, response)

    async def logout(self, token: str | None, response: Response) -> None:
        if token:
            await self.users.end_session(token_hash(token))
            await self.db.commit()
        response.delete_cookie(COOKIE, path="/")
