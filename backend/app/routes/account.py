import uuid
from typing import Annotated

from fastapi import APIRouter, Depends

from app.routes.deps import SignedIn
from app.schemas.base import Ids
from app.schemas.products import ProductCard
from app.schemas.users import CodeLogin, ProfilePatch, UserOut
from app.services.users import AccountService

router = APIRouter(prefix="/account", tags=["My account"])
Service = Annotated[AccountService, Depends()]


@router.get("", response_model=UserOut)
async def me(user: SignedIn):
    return user


@router.patch("", response_model=UserOut)
async def edit_me(data: ProfilePatch, user: SignedIn, s: Service):
    return await s.update(user, data)


@router.put("/contact", response_model=UserOut)
async def set_contact(data: CodeLogin, user: SignedIn, s: Service):
    """Add or change the phone or email. First ask for a code to be sent to it."""
    return await s.set_contact(user, data)


@router.get("/wishlist")
async def wishlist(user: SignedIn, s: Service) -> list[ProductCard]:
    return await s.wishlist(user)


@router.post("/wishlist")
async def save(data: Ids, user: SignedIn, s: Service) -> list[ProductCard]:
    return await s.save(user, data.ids)


@router.delete("/wishlist/{product_id}", status_code=204)
async def unsave(product_id: uuid.UUID, user: SignedIn, s: Service) -> None:
    await s.unsave(user, product_id)
