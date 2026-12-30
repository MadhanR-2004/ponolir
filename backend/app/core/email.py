"""Sends an email through Outlook (Microsoft 365) or any SMTP service. The settings decide which one."""

import asyncio
import logging
import smtplib
import ssl
import time
from contextlib import suppress
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid
from functools import lru_cache
from typing import Protocol

import httpx

from app.core.config import Settings, get_settings
from app.core.errors import ApiError

log = logging.getLogger("ponolir")
TIMEOUT = 15


class Mailer(Protocol):
    async def send(self, to: str, subject: str, text: str, html: str) -> None: ...


class OutlookMailer:
    """Microsoft Graph with an app's own secret. Outlook no longer accepts plain passwords for long."""

    def __init__(self, s: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self.s, self.transport = s, transport
        self.token, self.token_ends = "", 0.0

    async def _get_token(self, client: httpx.AsyncClient) -> str:
        if time.monotonic() >= self.token_ends:
            r = await client.post(
                f"https://login.microsoftonline.com/{self.s.outlook_tenant_id}/oauth2/v2.0/token",
                data={
                    "grant_type": "client_credentials",
                    "client_id": self.s.outlook_client_id,
                    "client_secret": self.s.outlook_client_secret.get_secret_value(),
                    "scope": "https://graph.microsoft.com/.default",
                },
            )
            if r.status_code != 200:
                raise RuntimeError(f"Microsoft sign-in answered {r.status_code}: {_reason(r)}")
            self.token, self.token_ends = r.json()["access_token"], time.monotonic() + r.json()["expires_in"] - 120
        return self.token

    async def send(self, to: str, subject: str, text: str, html: str) -> None:
        async with httpx.AsyncClient(timeout=TIMEOUT, transport=self.transport) as client:
            r = await client.post(
                f"https://graph.microsoft.com/v1.0/users/{self.s.email_from}/sendMail",
                headers={"Authorization": f"Bearer {await self._get_token(client)}"},
                json={
                    "message": {
                        "subject": subject,
                        "body": {"contentType": "HTML", "content": html},
                        "toRecipients": [{"emailAddress": {"address": to}}],
                    },
                    "saveToSentItems": False,  # sign-in codes should not pile up in the mailbox
                },
            )
        if r.status_code != 202:
            self.token_ends = 0.0  # permissions may have changed, so ask for a new token next time
            raise RuntimeError(f"Outlook answered {r.status_code}: {_reason(r)}")


def _reason(r: httpx.Response) -> str:
    try:
        data = r.json()
        error = data["error"]
        text = f"{error['code']} {error['message']}" if isinstance(error, dict) else data["error_description"]
        return text.splitlines()[0][:300]
    except (ValueError, KeyError, TypeError, IndexError):
        return "no reason given"


class SmtpMailer:
    """Always encrypted: port 465 from the start, any other port with STARTTLS."""

    def __init__(self, s: Settings):
        self.s = s

    async def send(self, to: str, subject: str, text: str, html: str) -> None:
        m = EmailMessage()
        m["From"] = formataddr((self.s.email_from_name, self.s.email_from))
        m["To"], m["Subject"], m["Date"] = to, subject, formatdate()
        m["Message-ID"] = make_msgid(domain=self.s.email_from.rsplit("@", 1)[1])
        m["Auto-Submitted"] = "auto-generated"
        m.set_content(text)
        m.add_alternative(html, subtype="html")
        await asyncio.to_thread(self._deliver, m)  # smtplib would block the other requests

    def _deliver(self, m: EmailMessage) -> None:
        s, tls = self.s, ssl.create_default_context()
        at_once = s.smtp_port == 465
        with (
            smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, timeout=TIMEOUT, context=tls)
            if at_once
            else smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=TIMEOUT)
        ) as server:
            if not at_once:
                server.starttls(context=tls)
            if s.smtp_username:
                server.login(s.smtp_username, s.smtp_password.get_secret_value())
            server.send_message(m)


@lru_cache
def get_mailer() -> Mailer | None:
    """None when no email service is set."""
    s = get_settings()
    return {"outlook": OutlookMailer, "smtp": SmtpMailer}[s.email_provider](s) if s.email_provider else None


async def send_email(mailer: Mailer, to: str, subject: str, text: str, html: str) -> None:
    try:
        await mailer.send(to, subject, text, html)
    except (OSError, RuntimeError, smtplib.SMTPException, httpx.HTTPError) as e:
        log.error("email was not sent: %s: %s", type(e).__name__, e)
        raise ApiError(503, "We could not send the email. Please try again in a few minutes") from e


async def send_later(to: str, subject: str, text: str, html: str) -> None:
    """For news about an order. It runs after the answer was sent, and a failed email must not undo anything."""
    mailer = get_mailer()
    if mailer is None:
        log.warning("email not sent, no email service is set: %s", subject)
        return
    with suppress(ApiError):  # already written in the log
        await send_email(mailer, to, subject, text, html)
