import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.exc import DBAPIError, IntegrityError
from starlette.exceptions import HTTPException

log = logging.getLogger("ponolir")

CODES = {
    400: "VALIDATION_FAILED",
    401: "NOT_SIGNED_IN",
    403: "NOT_ALLOWED",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    409: "CONFLICT",
    429: "TOO_MANY_REQUESTS",
    503: "UNAVAILABLE",
}


class ErrorInfo(BaseModel):
    code: str
    message: str
    field: str | None
    fields: dict[str, str]


class ErrorBody(BaseModel):
    """Every refused request is answered in this shape. `fields` has one message for each wrong field."""

    error: ErrorInfo


class ApiError(Exception):
    def __init__(
        self,
        status: int,
        message: str,
        field: str | None = None,
        code: str | None = None,
        headers: dict[str, str] | None = None,
    ):
        self.status, self.message, self.field, self.headers = status, message, field, headers
        self.code = code or CODES.get(status, "ERROR")


def not_found(what: str = "Item") -> ApiError:
    return ApiError(404, f"{what} not found")


def body(code: str, message: str, field: str | None = None, fields: dict[str, str] | None = None) -> dict:
    return {"error": {"code": code, "message": message, "field": field, "fields": fields or {}}}


def _field(e: dict) -> str:
    out = ""
    for part in [p for p in e["loc"] if p not in ("body", "query", "path")] + [e.get("ctx", {}).get("field", "")]:
        out += f"[{part}]" if isinstance(part, int) else (f".{part}" if out and part else str(part))
    return out


WORDS = {
    "missing": "This is required",
    "string_too_short": "This is too short",
    "string_too_long": "This is too long",
    "string_pattern_mismatch": "This is not in the right format",
    "extra_forbidden": "This field is not known",
}


def _message(e: dict) -> str:
    if e["type"] == "string_too_short" and e["ctx"]["min_length"] == 1:
        return WORDS["missing"]
    return WORDS.get(e["type"]) or e["msg"].removeprefix("Value error, ")


# Database rules that can still be hit after our own checks, for example when two people save at the same time.
CONSTRAINTS = {
    "category_slug_key": ("name", "There is already a category with this name here"),
    "users_email_key": ("email", "This email is already used"),
    "users_phone_key": ("phone", "This phone number is already used"),
    "product_category_id_fkey": ("categoryId", "Choose a category that exists"),
    "category_parent_id_fkey": ("parentId", "Choose a category that exists"),
    "orders_courier_check": ("courier", "Write which courier has the parcel"),
    "users_admin_login_check": ("password", "An admin needs an email and a password"),
}


def from_integrity_error(exc: DBAPIError) -> ApiError:
    """Turn a database rule into a clear answer without exposing SQL."""
    cause = getattr(exc.orig, "__cause__", None) or exc.orig
    state, constraint = getattr(cause, "sqlstate", None), getattr(cause, "constraint_name", None)
    log.warning("refused by the database: %s %s", state, constraint)
    if state == "23503" and "still referenced" in str(getattr(cause, "detail", "")):
        return ApiError(409, "This is still in use, so it cannot be removed", None, "IN_USE")
    field, message = CONSTRAINTS.get(constraint, (None, None))
    if state == "23505":
        return ApiError(409, message or "This already exists", field, "DUPLICATE")
    if state == "23514" and not constraint:  # raised by our own triggers, already written for people
        return ApiError(400, str(getattr(cause, "message", None) or cause))
    return ApiError(400, message or "A value is not allowed", field)


def install(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def api_error(_: Request, e: ApiError):
        fields = {e.field: e.message} if e.field else None
        return JSONResponse(body(e.code, e.message, e.field, fields), e.status, headers=e.headers)

    @app.exception_handler(IntegrityError)
    async def integrity(request: Request, e: IntegrityError):
        return await api_error(request, from_integrity_error(e))

    @app.exception_handler(RequestValidationError)
    async def validation(_: Request, e: RequestValidationError):
        fields: dict[str, str] = {}
        for x in e.errors():
            fields.setdefault(_field(x), _message(x))
        field, message = next(iter(fields.items()))
        fields.pop("", None)
        return JSONResponse(body("VALIDATION_FAILED", message, field or None, fields), 400)

    @app.exception_handler(HTTPException)
    async def http(_: Request, e: HTTPException):
        return JSONResponse(body(CODES.get(e.status_code, "ERROR"), str(e.detail)), e.status_code, headers=e.headers)

    @app.exception_handler(Exception)
    async def unexpected(_: Request, e: Exception):
        log.exception("unhandled error", exc_info=e)
        return JSONResponse(body("SERVER_ERROR", "Something went wrong"), 500)
