"""City and state of a pincode or a position. Everything is on our own server: no customer's location goes elsewhere."""

import csv
import math
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path

from app.core.errors import ApiError, not_found
from app.schemas.places import NearbyOut, PincodeOut, PositionIn

FILE = Path(__file__).parents[1] / "data" / "pincodes.csv"
KM = 111  # in one degree of latitude
FAR = 30  # km. With no post office this close, the position is not in India
Offices = dict[tuple[int, int], list[tuple[float, float, str]]]


@lru_cache(maxsize=1)
def _read() -> tuple[dict[str, tuple[str, str]], Offices]:
    """The place of each pincode, and the post offices sorted into squares of one degree."""
    places, offices = {}, defaultdict(list)
    with FILE.open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            places[row["pincode"]] = row["city"], row["state"]
            for office in row["offices"].split():
                lat, lon = map(float, office.split(":"))
                offices[int(lat), int(lon)].append((lat, lon, row["pincode"]))
    return places, dict(offices)


def find(pincode: str) -> PincodeOut:
    place = _read()[0].get(pincode)
    if place is None:
        raise not_found("Pincode")
    return PincodeOut(pincode=pincode, city=place[0], state=place[1])


def near(at: PositionIn) -> NearbyOut:
    places, offices = _read()
    wide = math.cos(math.radians(at.latitude))  # a degree of longitude is shorter in the north
    row, column = math.floor(at.latitude), math.floor(at.longitude)
    around = [o for y in (-1, 0, 1) for x in (-1, 0, 1) for o in offices.get((row + y, column + x), ())]
    by_distance = sorted(
        (KM * math.hypot(lat - at.latitude, (lon - at.longitude) * wide), pincode) for lat, lon, pincode in around
    )
    close = [pincode for km, pincode in by_distance[:40] if km <= FAR]
    if not close:
        raise ApiError(404, "We could not find a place in India there")
    # One office with a wrong position must not decide the city.
    city, state = Counter(places[p] for p in close[:5]).most_common(1)[0][0]
    pincodes = [p for p in dict.fromkeys(close) if places[p] == (city, state)]
    return NearbyOut(city=city, state=state, pincodes=pincodes[:4])
