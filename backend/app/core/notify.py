"""Sends sign-in codes. Email goes through app/core/email.py. No SMS service has been chosen yet: add one here."""

import logging
from typing import Protocol

from app.core.config import get_settings
from app.core.email import Mailer, get_mailer, send_email
from app.core.errors import ApiError

log = logging.getLogger("ponolir")

HTML = """<div style="background:#fbf8f5;padding:40px 16px;color:#3a3137;font-family:Arial,sans-serif;
text-align:center">
<p style="font-family:Georgia,serif;font-size:24px;letter-spacing:8px;margin:0 0 32px">PONOLIR</p>
<p style="font-size:16px;margin:0 0 16px">Your code is</p>
<p style="font-size:34px;font-weight:bold;letter-spacing:8px;margin:0 0 24px">{code}</p>
<p style="font-size:14px;line-height:22px;color:#6b5f66;margin:0">It works once, for {minutes} minutes.<br>
If you did not ask for it, you can ignore this email. Never share the code with anyone.</p>
</div>"""


class Sender(Protocol):
    async def send_code(self, channel: str, destination: str, code: str) -> None: ...


class EmailSender:
    def __init__(self, mailer: Mailer):
        self.mailer = mailer

    async def send_code(self, channel: str, destination: str, code: str) -> None:
        minutes = get_settings().otp_minutes
        text = (
            f"Your Ponolir code is {code}\n\nIt works once, for {minutes} minutes.\n"
            "If you did not ask for it, you can ignore this email. Never share the code with anyone.\n"
        )
        html = HTML.format(code=code, minutes=minutes)
        await send_email(self.mailer, destination, f"{code} is your Ponolir code", text, html)


class DevelopmentSender:
    async def send_code(self, channel: str, destination: str, code: str) -> None:
        log.warning("DEVELOPMENT ONLY: %s code for %s is %s", channel, destination, code)


def get_sender(channel: str) -> Sender:
    if channel == "email" and (mailer := get_mailer()):
        return EmailSender(mailer)
    if not get_settings().is_production:
        return DevelopmentSender()
    if channel == "phone" and get_mailer():
        raise ApiError(503, "Codes by text message are not set up yet. Please use your email address")
    raise ApiError(503, "Sign-in codes are not set up yet")
