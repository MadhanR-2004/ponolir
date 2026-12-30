from typing import Annotated

from pydantic import Field

from app.models.enums import IndianState
from app.schemas.base import ApiModel, Out


class PincodeOut(Out):
    pincode: str
    city: str
    state: IndianState


class PositionIn(ApiModel):
    latitude: Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
    longitude: Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]


class NearbyOut(Out):
    city: str
    state: IndianState
    pincodes: list[str] = Field(description="The closest first. Often not exact, so the customer chooses")
