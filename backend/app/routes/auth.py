from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from app.core.security import client_ip
from app.schemas.users import CodeLogin, CodeRequest, PasswordLogin, PasswordSet, UserOut
from app.services.auth import COOKIE, AuthService

router = APIRouter(prefix="/auth", tags=["Sign in"])
Service = Annotated[AuthService, Depends()]


@router.post("/code", status_code=204)
async def send_code(data: CodeRequest, request: Request, s: Service) -> None:
    """Sends a 6-digit code. The answer is the same whether or not an account exists."""
    await s.send_code(data, client_ip(request))


@router.post("/login/code", response_model=UserOut)
async def code_login(data: CodeLogin, response: Response, s: Service):
    """Customers only. Makes the account the first time."""
    return await s.code_login(data, response)


@router.post("/login/password", response_model=UserOut)
async def password_login(data: PasswordLogin, request: Request, response: Response, s: Service):
    """Customers and admins."""
    return await s.password_login(data, client_ip(request), response)


@router.post("/password", response_model=UserOut)
async def set_password(data: PasswordSet, response: Response, s: Service):
    """Make an account with a password, or reset a forgotten one. First ask for a code (purpose password_reset)."""
    return await s.set_password(data, response)


@router.post("/logout", status_code=204)
async def logout(request: Request, response: Response, s: Service) -> None:
    await s.logout(request.cookies.get(COOKIE), response)
