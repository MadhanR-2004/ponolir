"""Helps to fill in an address."""

import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Request

from app.core.cache import public_cache
from app.core.ratelimit import limit
from app.core.security import client_ip
from app.schemas.orders import Pincode
from app.schemas.places import NearbyOut, PincodeOut, PositionIn
from app.services import places

router = APIRouter(tags=["Places"])


@router.get("/pincodes/{pincode}", dependencies=[Depends(public_cache)])
async def find_pincode(pincode: Annotated[Pincode, Path()]) -> PincodeOut:
    return await asyncio.to_thread(places.find, pincode)


@router.post("/pincodes/near")
async def pincodes_near(data: PositionIn, request: Request) -> NearbyOut:
    """POST, so that where a customer lives is never written in a log or kept by a cache."""
    await limit("near", client_ip(request), 60, 600)
    return await asyncio.to_thread(places.near, data)
