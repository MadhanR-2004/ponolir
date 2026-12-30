"""python -m app.cli load-demo      fills an empty shop with the products, photos and words kept in the folder demo
python -m app.cli replace-demo   deletes everything in the shop except the admins, then does the same. Asks first
python -m app.cli save-demo      puts the shop as it is now into that folder. No customers, orders or passwords
python -m app.cli test-email     sends a test email, to check the email settings
python -m app.cli cleanup        removes expired sessions, old codes and photos that nothing uses; run it once a day
python -m app.cli openapi        prints the API description that the website's types are made from"""

import asyncio
import json
import sys

from pydantic import ValidationError
from sqlalchemy.engine import make_url

import app.models  # noqa: F401
from app.core.config import get_settings, settings_problems
from app.core.email import get_mailer, send_email
from app.core.errors import ApiError
from app.crud.users import OtpRepository
from app.db.session import get_engine, get_sessionmaker
from app.services.demo import load_demo, replace_with_demo, save_demo, what_is_here
from app.services.tidy import remove_unused_photos, tidy_orders


async def demo(work) -> str:
    async with get_sessionmaker()() as db:
        products, photos = await work(db)
    await get_engine().dispose()
    return f"{products} products and {photos} photos"


async def replace(db) -> tuple[int, int]:
    print(f"This deletes {await what_is_here(db)} in the database {make_url(get_settings().database_url).database}.")
    print("Only the admin logins stay. It cannot be undone.")
    answer = await asyncio.to_thread(input, "Type delete to go on: ")
    if answer.strip().lower() != "delete":
        sys.exit("Nothing was changed")
    return await replace_with_demo(db)


async def cleanup() -> int:
    async with get_sessionmaker()() as db:
        await OtpRepository(db).remove_expired()
        await db.commit()
        photos = await remove_unused_photos(db)
    try:
        await tidy_orders()
    except ApiError as e:  # no payment service is set
        print("Orders were not checked:", e.message)
    await get_engine().dispose()
    return photos


def test_email() -> None:
    try:
        mailer = get_mailer()
    except ValidationError as e:
        sys.exit(settings_problems(e))
    if not mailer:
        sys.exit("No email service is set. Fill in PONOLIR_EMAIL_PROVIDER in backend/.env first (see docs/EMAIL.md)")
    to, text = input("Send a test email to: ").strip(), "The email settings of the shop work."
    try:
        asyncio.run(send_email(mailer, to, "Test email from Ponolir", text, f"<p>{text}</p>"))
    except ApiError:
        sys.exit("Not sent. The reason is in the line above. docs/EMAIL.md lists the common ones.")
    print("Accepted by the email service. Check the inbox, and the spam folder too.")


def main() -> None:
    command = sys.argv[1] if len(sys.argv) == 2 else None
    if command == "load-demo":
        print(asyncio.run(demo(load_demo)), "added")
    elif command == "replace-demo":
        print(asyncio.run(demo(replace)), "are in the shop now")
    elif command == "save-demo":
        print(asyncio.run(demo(save_demo)), "saved in the folder demo")
    elif command == "test-email":
        test_email()
    elif command == "cleanup":
        print(asyncio.run(cleanup()), "unused photos removed")
    elif command == "openapi":
        from app.main import app as api

        print(json.dumps(api.openapi(), indent=2))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
