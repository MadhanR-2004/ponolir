"""Sends sign-in codes. No SMS or email provider has been chosen yet: add one here and return it below."""

import logging
from typing import Protocol

from app.core.config import get_settings
from app.core.errors import ApiError

log = logging.getLogger("ponolir")


class Sender(Protocol):
    async def send_code(self, channel: str, destination: str, code: str) -> None: ...


class DevelopmentSender:
    async def send_code(self, channel: str, destination: str, code: str) -> None:
        log.warning("DEVELOPMENT ONLY: %s code for %s is %s", channel, destination, code)


def get_sender() -> Sender:
    if get_settings().is_production:
        raise ApiError(503, "Sign-in codes are not set up yet")
    return DevelopmentSender()
