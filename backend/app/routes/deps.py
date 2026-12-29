from typing import Annotated

from fastapi import Depends, Request

from app.core.errors import ApiError
from app.core.security import token_hash
from app.crud.users import UserRepository
from app.db.session import DB
from app.models.enums import UserRole
from app.models.users import User
from app.services.auth import COOKIE


async def optional_user(request: Request, db: DB) -> User | None:
    token = request.cookies.get(COOKIE)
    return await UserRepository(db).by_session(token_hash(token)) if token else None


MaybeUser = Annotated[User | None, Depends(optional_user)]


async def current_user(user: MaybeUser) -> User:
    if user is None:
        raise ApiError(401, "Please sign in")
    return user


SignedIn = Annotated[User, Depends(current_user)]


async def current_admin(user: SignedIn) -> User:
    if user.role != UserRole.admin:
        raise ApiError(403, "Only an admin can do this")
    return user


Admin = Annotated[User, Depends(current_admin)]
