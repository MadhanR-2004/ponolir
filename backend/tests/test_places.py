import csv
import re

import pytest

from app.models.enums import IndianState
from app.services.places import FILE


@pytest.mark.parametrize(
    ("pincode", "city", "state"),
    [
        ("600017", "Chennai", "Tamil Nadu"),
        ("600119", "Chennai", "Tamil Nadu"),  # its district is Chengalpattu
        ("641001", "Coimbatore", "Tamil Nadu"),
        ("605001", "Puducherry", "Puducherry"),
        ("110001", "Delhi", "Delhi"),
        ("194101", "Leh", "Ladakh"),
        ("396210", "Daman", "Dadra and Nagar Haveli and Daman and Diu"),
    ],
)
async def test_a_pincode_gives_city_and_state(web, pincode, city, state):
    r = await web.get(f"/pincodes/{pincode}")
    assert (r.status_code, r.json()) == (200, {"pincode": pincode, "city": city, "state": state})
    assert "public" in r.headers["cache-control"]


async def test_unknown_and_wrong_pincodes(web):
    r = await web.get("/pincodes/999999")
    assert (r.status_code, r.json()["error"]["message"], r.headers["cache-control"]) == (
        404, "Pincode not found", "no-store",
    )  # fmt: skip
    for wrong in ("012345", "60001", "6000177", "abcdef"):
        r = await web.get(f"/pincodes/{wrong}")
        assert (r.status_code, r.json()["error"]["field"]) == (400, "pincode"), wrong


@pytest.mark.parametrize(
    ("latitude", "longitude", "city", "state", "pincode"),
    [
        (13.041, 80.236, "Chennai", "Tamil Nadu", "600017"),
        (12.9716, 77.5946, "Bengaluru", "Karnataka", "560001"),
        (28.6315, 77.2167, "Delhi", "Delhi", "110001"),
        (8.0883, 77.5385, "Kanyakumari", "Tamil Nadu", "629702"),
    ],
)
async def test_a_position_gives_city_state_and_pincodes_to_choose_from(web, latitude, longitude, city, state, pincode):
    r = await web.post("/pincodes/near", json={"latitude": latitude, "longitude": longitude})
    found = r.json()
    assert (r.status_code, found["city"], found["state"]) == (200, city, state)
    assert pincode in found["pincodes"] and len(set(found["pincodes"])) == len(found["pincodes"]) <= 4
    assert r.headers["cache-control"] == "no-store"


async def test_positions_outside_india_and_wrong_ones(web):
    for latitude, longitude in ((51.5, -0.12), (0, 0), (90, 180), (-90, -180), (10, 85)):
        r = await web.post("/pincodes/near", json={"latitude": latitude, "longitude": longitude})
        assert r.status_code == 404, (latitude, longitude)
    for wrong, field in (({"latitude": 91, "longitude": 80}, "latitude"), ({"latitude": 13}, "longitude")):
        r = await web.post("/pincodes/near", json=wrong)
        assert (r.status_code, r.json()["error"]["field"]) == (400, field)


async def test_too_many_positions_are_refused(web):
    here = {"latitude": 13.041, "longitude": 80.236}
    answers = [(await web.post("/pincodes/near", json=here)).status_code for _ in range(61)]
    assert answers == [200] * 60 + [429]


def test_every_line_of_the_file_is_right():
    with FILE.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len({r["pincode"] for r in rows}) == len(rows) > 19_000
    assert {r["state"] for r in rows} == {s.value for s in IndianState}
    for r in rows:
        assert re.fullmatch("[1-8][0-9]{5}", r["pincode"]), r
        assert re.fullmatch(r"[A-Z][A-Za-z0-9 .-]*", r["city"]), r
