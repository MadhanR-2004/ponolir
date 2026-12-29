import json
import smtplib

import httpx
import pytest
from pydantic import ValidationError

from app.core import email, notify
from app.core.config import Settings
from app.core.errors import ApiError

OUTLOOK = {
    "email_provider": "outlook",
    "email_from": "shop@example.com",
    "outlook_tenant_id": "tenant",
    "outlook_client_id": "client",
    "outlook_client_secret": "secret",
}
SMTP = {
    "email_provider": "smtp",
    "email_from": "shop@example.com",
    "smtp_host": "smtp.example.com",
    "smtp_username": "user",
    "smtp_password": "pass",
}


def microsoft(calls, send_status=202, token_status=200):
    def answer(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.url.host == "login.microsoftonline.com":
            error = {"error": "invalid_client", "error_description": "AADSTS7000215: Invalid client secret.\r\nTrace"}
            good = {"access_token": "a-token", "expires_in": 3599}
            return httpx.Response(token_status, json=good if token_status == 200 else error)
        error = {"error": {"code": "ErrorAccessDenied", "message": "Access is denied."}}
        return httpx.Response(send_status, json=None if send_status == 202 else error)

    return httpx.MockTransport(answer)


async def test_outlook_sends_and_keeps_its_token():
    calls = []
    mailer = email.OutlookMailer(Settings(**OUTLOOK), microsoft(calls))
    for _ in range(2):
        await notify.EmailSender(mailer).send_code("email", "buyer@example.com", "012345")
    assert [c.url.path for c in calls] == ["/tenant/oauth2/v2.0/token"] + ["/v1.0/users/shop@example.com/sendMail"] * 2
    sent = json.loads(calls[1].content)
    assert calls[1].headers["authorization"] == "Bearer a-token"
    assert sent["message"]["toRecipients"] == [{"emailAddress": {"address": "buyer@example.com"}}]
    assert "012345" in sent["message"]["body"]["content"] and sent["saveToSentItems"] is False


@pytest.mark.parametrize(
    ("answers", "reason"),
    [({"token_status": 401}, "AADSTS7000215"), ({"send_status": 403}, "ErrorAccessDenied Access is denied")],
)
async def test_a_refusal_is_logged_without_secrets(caplog, answers, reason):
    mailer = email.OutlookMailer(Settings(**OUTLOOK), microsoft([], **answers))
    with pytest.raises(ApiError) as e:
        await notify.EmailSender(mailer).send_code("email", "buyer@example.com", "012345")
    assert e.value.status == 503 and reason in caplog.text
    assert "secret " not in caplog.text and "012345" not in caplog.text and "a-token" not in caplog.text


@pytest.mark.parametrize("port", [587, 465])
async def test_smtp_is_always_encrypted(monkeypatch, port):
    steps = []

    class Server:
        def __init__(self, host, port, timeout, context=None):
            steps.append(("open", host, port, context is not None))

        def __enter__(self):
            return self

        def __exit__(self, *_): ...

        def starttls(self, context):
            steps.append("starttls")

        def login(self, *who):
            steps.append(("login", *who))

        def send_message(self, m):
            steps.append(m)

    monkeypatch.setattr(smtplib, "SMTP", Server)
    monkeypatch.setattr(smtplib, "SMTP_SSL", Server)
    mailer = email.SmtpMailer(Settings(**SMTP, smtp_port=port))
    await notify.EmailSender(mailer).send_code("email", "buyer@example.com", "012345")
    *before, message = steps
    first = ("open", "smtp.example.com", port, port == 465)
    assert before == [first] + ([] if port == 465 else ["starttls"]) + [("login", "user", "pass")]
    assert message["From"] == "Ponolir <shop@example.com>" and message["To"] == "buyer@example.com"
    assert "012345" in message.get_body(("plain",)).get_content()
    assert "012345" in message.get_body(("html",)).get_content()


async def test_a_failed_email_gives_a_clear_answer(web, monkeypatch):
    mailer = email.OutlookMailer(Settings(**OUTLOOK), microsoft([], send_status=403))
    monkeypatch.setattr(notify, "get_mailer", lambda: mailer)
    r = await web.post("/auth/code", json={"contact": "buyer@example.com"})
    assert r.status_code == 503 and "could not send" in r.json()["error"]["message"]


@pytest.mark.parametrize("missing", ["email_from", "outlook_client_secret"])
def test_half_filled_settings_are_refused(missing):
    with pytest.raises(ValidationError, match=f"PONOLIR_{missing.upper()}"):
        Settings(**{k: v for k, v in OUTLOOK.items() if k != missing})
