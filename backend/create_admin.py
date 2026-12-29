"""Makes an admin login for the shop. Run it in the backend folder and answer the questions:

uv run python create_admin.py"""

import asyncio
import getpass
import os
import sys
from pathlib import Path

os.chdir(Path(__file__).parent)  # so .env is found from any folder

from pydantic import ValidationError  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.exc import IntegrityError, SQLAlchemyError  # noqa: E402

import app.models  # noqa: E402, F401
from app.core.config import get_settings, settings_problems  # noqa: E402
from app.core.errors import from_integrity_error  # noqa: E402
from app.db.session import get_engine, get_sessionmaker  # noqa: E402
from app.schemas.users import AdminIn  # noqa: E402
from app.services.users import UserAdminService  # noqa: E402


def ask_password() -> str:
    while True:
        password = getpass.getpass("Password (12 characters or more, hidden while you type): ")
        if password == getpass.getpass("Password again: "):
            return password
        print("  The passwords do not match. Try again.")


QUESTIONS = {"name": lambda: input("Name: "), "email": lambda: input("Email: "), "password": ask_password}


def ask(answers: dict[str, str], fields: list[str]) -> AdminIn:
    """Asks for these fields, and again for each one that is not valid."""
    while True:
        for field in fields:
            answers[field] = QUESTIONS[field]()
        try:
            return AdminIn(**answers)
        except ValidationError as e:
            wrong = {str(x["loc"][0]): x["msg"] for x in e.errors()}
            for field, message in wrong.items():
                print(f"  {field}: {message}")
            fields = [f for f in QUESTIONS if f in wrong]


async def create_admin() -> str:
    try:
        async with get_sessionmaker()() as db:
            await db.execute(text("select 1 from users limit 1"))  # before asking anything
    except (OSError, SQLAlchemyError) as e:
        reason = str(getattr(e, "orig", None) or e).splitlines()[0]
        sys.exit(f"The database is not ready: {reason}\nCheck PONOLIR_DATABASE_URL, then run: alembic upgrade head")
    except Exception as e:  # the database driver reports a wrong password or name in its own way
        sys.exit(f"Could not open the database: {e}\nCheck PONOLIR_DATABASE_URL in backend/.env")

    answers: dict[str, str] = {}
    fields = list(QUESTIONS)
    while True:
        admin = ask(answers, fields)
        try:
            async with get_sessionmaker()() as db:
                await UserAdminService(db).create_admin(admin)
            await get_engine().dispose()
            return admin.email
        except IntegrityError as e:
            print(f"  {from_integrity_error(e).message}")
            fields = ["email"]


def main() -> None:
    try:
        get_settings()
    except ValidationError as e:
        sys.exit(f"{settings_problems(e)}\nStart from .env.example if you have no .env file.")
    try:
        email = asyncio.run(create_admin())
    except (KeyboardInterrupt, EOFError):
        sys.exit("\nStopped. No admin was created.")
    print(f"Admin created: {email}\nSign in on the website at /sign-in, with a password.")


if __name__ == "__main__":
    main()
