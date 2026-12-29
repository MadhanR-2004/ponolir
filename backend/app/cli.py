"""python -m app.cli create-admin   makes the first admin login
python -m app.cli load-demo      adds the products and photos from the design (development only)
python -m app.cli cleanup        removes expired sessions and codes; run it once a day
python -m app.cli openapi        prints the API description that the website's types are made from"""

import asyncio
import getpass
import json
import sys

from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError

import app.models  # noqa: F401
from app.core.errors import from_integrity_error
from app.crud.users import OtpRepository
from app.db.session import get_engine, get_sessionmaker
from app.schemas.users import AdminIn
from app.services.demo import load_demo
from app.services.users import UserAdminService


async def create_admin(name: str, email: str, password: str) -> None:
    async with get_sessionmaker()() as db:
        await UserAdminService(db).create_admin(AdminIn(name=name, email=email, password=password))
    await get_engine().dispose()


async def demo() -> int:
    async with get_sessionmaker()() as db:
        count = await load_demo(db)
    await get_engine().dispose()
    return count


async def cleanup() -> None:
    async with get_sessionmaker()() as db:
        await OtpRepository(db).remove_expired()
        await db.commit()
    await get_engine().dispose()


def main() -> None:
    command = sys.argv[1] if len(sys.argv) == 2 else None
    if command == "load-demo":
        print(asyncio.run(demo()), "demo products added")
    elif command == "cleanup":
        asyncio.run(cleanup())
    elif command == "openapi":
        from app.main import app as api

        print(json.dumps(api.openapi(), indent=2))
    elif command == "create-admin":
        name, email = input("Name: "), input("Email: ")
        password = getpass.getpass("Password (12 characters or more): ")
        if password != getpass.getpass("Password again: "):
            sys.exit("The passwords do not match")
        try:
            asyncio.run(create_admin(name, email, password))
        except ValidationError as e:
            sys.exit("\n".join(f"{x['loc'][0]}: {x['msg']}" for x in e.errors()))
        except IntegrityError as e:
            sys.exit(from_integrity_error(e).message)
        print("Admin created. Sign in at /admin")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
