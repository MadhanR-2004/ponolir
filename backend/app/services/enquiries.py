import uuid
from collections.abc import Sequence

from app.core.ratelimit import limit
from app.core.security import utcnow
from app.crud.enquiries import EnquiryRepository, NewsletterRepository
from app.db.session import DB
from app.models.enquiries import Enquiry
from app.models.enums import EnquiryStatus
from app.models.users import User
from app.schemas.enquiries import EnquiryIn


class EnquiryService:
    def __init__(self, db: DB):
        self.db, self.repo, self.letters = db, EnquiryRepository(db), NewsletterRepository(db)

    async def send(self, data: EnquiryIn, user: User | None, ip: str) -> Enquiry:
        await limit("enquiry", ip, 10, 3600)
        values = data.model_dump(exclude={"consent"})
        enquiry = await self.repo.add(**values, consent_at=utcnow(), user_id=user.id if user else None)
        await self.db.commit()
        return enquiry

    async def subscribe(self, email: str, ip: str) -> None:
        await limit("newsletter", ip, 10, 3600)
        await self.letters.subscribe(email)
        await self.db.commit()

    async def page(self, status: EnquiryStatus | None, offset: int, limit_: int) -> tuple[Sequence[Enquiry], int]:
        return await self.repo.page(offset, limit_, *([Enquiry.status == status] if status else []))

    async def set_status(self, id_: uuid.UUID, status: EnquiryStatus) -> Enquiry:
        row = await self.repo.change(await self.repo.must_get(id_, "Enquiry"), {"status": status})
        await self.db.commit()
        return row
