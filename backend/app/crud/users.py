import uuid

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert

from app.core.security import utcnow
from app.crud.base import Repository
from app.models.enums import OtpPurpose
from app.models.users import LoginOtp, User, UserSession, WishlistItem


class UserRepository(Repository[User]):
    model = User
    order_by = (User.created_at.desc(), User.id)

    async def by_contact(self, contact: str) -> User | None:
        return await self.db.scalar(select(User).where((User.email if "@" in contact else User.phone) == contact))

    async def by_session(self, token_hash: str) -> User | None:
        s = UserSession
        return await self.db.scalar(
            select(User)
            .join(s, s.user_id == User.id)
            .where(s.token_hash == token_hash, s.expires_at > utcnow(), User.is_active)
        )

    async def add_session(self, user_id: uuid.UUID, token_hash: str, expires_at) -> None:
        self.db.add(UserSession(user_id=user_id, token_hash=token_hash, expires_at=expires_at))
        await self.db.flush()

    async def end_session(self, token_hash: str) -> None:
        await self.db.execute(delete(UserSession).where(UserSession.token_hash == token_hash))

    async def end_all_sessions(self, user_id: uuid.UUID) -> None:
        await self.db.execute(delete(UserSession).where(UserSession.user_id == user_id))


class OtpRepository(Repository[LoginOtp]):
    model = LoginOtp

    async def try_latest(self, destination: str, purpose: OtpPurpose) -> LoginOtp | None:
        """Counts one attempt on the newest code, in a single step so parallel guesses are all counted."""
        o = LoginOtp
        latest = (
            select(o.id)
            .where(o.destination == destination, o.purpose == purpose)
            .order_by(o.created_at.desc(), o.id)
            .limit(1)
            .scalar_subquery()
        )
        return await self.db.scalar(
            update(o)
            .where(o.id == latest, o.used_at.is_(None), o.expires_at > utcnow(), o.attempts < 5)
            .values(attempts=o.attempts + 1)
            .returning(o)
        )

    async def use(self, id_: uuid.UUID) -> bool:
        """True only for the first caller, so a code works once."""
        o = LoginOtp
        return (
            await self.db.scalar(
                update(o).where(o.id == id_, o.used_at.is_(None)).values(used_at=utcnow()).returning(o.id)
            )
            is not None
        )

    async def remove_expired(self) -> None:
        """Old codes and sessions are useless, so they do not pile up."""
        await self.db.execute(delete(LoginOtp).where(LoginOtp.expires_at < utcnow()))
        await self.db.execute(delete(UserSession).where(UserSession.expires_at < utcnow()))


class WishlistRepository(Repository[WishlistItem]):
    model = WishlistItem

    async def product_ids(self, user_id: uuid.UUID) -> list[uuid.UUID]:
        w = WishlistItem
        rows = select(w.product_id).where(w.user_id == user_id).order_by(w.created_at.desc(), w.product_id)
        return list(await self.db.scalars(rows))

    async def save(self, user_id: uuid.UUID, ids: list[uuid.UUID]) -> None:
        if ids:
            rows = [{"user_id": user_id, "product_id": i} for i in ids]
            await self.db.execute(insert(WishlistItem).values(rows).on_conflict_do_nothing())

    async def drop(self, user_id: uuid.UUID, product_id: uuid.UUID) -> None:
        w = WishlistItem
        await self.db.execute(delete(w).where(w.user_id == user_id, w.product_id == product_id))
