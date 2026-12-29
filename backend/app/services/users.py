import uuid

from app.core.errors import ApiError
from app.core.security import hash_password, utcnow
from app.crud.products import ProductQuery
from app.crud.users import UserRepository, WishlistRepository
from app.db.session import DB
from app.models.enums import OtpPurpose, UserRole
from app.models.users import User
from app.schemas.products import ProductCard
from app.schemas.users import AdminIn, CodeLogin, ProfilePatch, UserPatch
from app.services.auth import AuthService
from app.services.products import ProductService

MAX_SAVED = 200


class AccountService:
    """What people can do with their own account."""

    def __init__(self, db: DB):
        self.db, self.users, self.saved = db, UserRepository(db), WishlistRepository(db)
        self.auth, self.products = AuthService(db), ProductService(db)

    async def update(self, me: User, data: ProfilePatch) -> User:
        await self.users.change(me, data.model_dump(exclude_unset=True))
        await self.db.commit()
        return me

    async def set_contact(self, me: User, data: CodeLogin) -> User:
        """Adds or changes the email or phone, after a code proves it belongs to this person."""
        kind = "email" if "@" in data.contact else "phone"
        if me.role == UserRole.admin and kind == "email":
            raise ApiError(403, "An admin's email cannot be changed here")
        await self.auth.check_code(data.contact, OtpPurpose.login, data.code)
        other = await self.users.by_contact(data.contact)
        if other and other.id != me.id:
            raise ApiError(409, "Another account already uses this", "contact", "DUPLICATE")
        await self.users.change(me, {kind: data.contact, f"{kind}_verified_at": utcnow()})
        await self.db.commit()
        return me

    async def wishlist(self, me: User) -> list[ProductCard]:
        ids = await self.saved.product_ids(me.id)
        return (await self.products.cards(ProductQuery(ids=ids, sort="ids", limit=MAX_SAVED)))[0] if ids else []

    async def save(self, me: User, ids: list[uuid.UUID]) -> list[ProductCard]:
        known, _ = await self.products.cards(ProductQuery(ids=ids, sort="ids", limit=MAX_SAVED)) if ids else ([], 0)
        room = MAX_SAVED - len(await self.saved.product_ids(me.id))
        await self.saved.save(me.id, [c.id for c in known][: max(room, 0)])
        await self.db.commit()
        return await self.wishlist(me)

    async def unsave(self, me: User, product_id: uuid.UUID) -> None:
        await self.saved.drop(me.id, product_id)
        await self.db.commit()


class UserAdminService:
    """What an admin can do with other people's accounts."""

    def __init__(self, db: DB):
        self.db, self.users = db, UserRepository(db)

    async def page(self, role: UserRole | None, offset: int, limit: int):
        return await self.users.page(offset, limit, *([User.role == role] if role else []))

    async def create_admin(self, data: AdminIn) -> User:
        user = await self.users.add(
            **data.model_dump(exclude={"password"}),
            role=UserRole.admin,
            password_hash=await hash_password(data.password),
        )
        await self.db.commit()
        return user

    async def update(self, me: User, id_: uuid.UUID, data: UserPatch) -> User:
        user, values = await self.users.must_get(id_, "User"), data.model_dump(exclude_unset=True)
        # Nobody can lock themselves out, so there is always at least one admin.
        if user.id == me.id and {"role", "is_active"} & values.keys():
            raise ApiError(400, "You cannot change your own role or access")
        if "password" in values:
            values["password_hash"] = await hash_password(values.pop("password"))
        await self.users.change(user, values)
        if user.id != me.id and {"role", "is_active", "password_hash"} & values.keys():
            await self.users.end_all_sessions(user.id)
        await self.db.commit()
        return user
