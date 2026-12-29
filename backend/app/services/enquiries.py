import uuid

from app.core.errors import ApiError
from app.core.ratelimit import limit
from app.core.security import utcnow
from app.crud.enquiries import EnquiryRepository, NewsletterRepository
from app.crud.products import ProductRepository
from app.db.session import DB
from app.models.enquiries import Enquiry
from app.models.enums import EnquiryStatus, PublishStatus
from app.models.users import User
from app.schemas.enquiries import EnquiryIn


class EnquiryService:
    def __init__(self, db: DB):
        self.db, self.repo, self.letters, self.products = (
            db,
            EnquiryRepository(db),
            NewsletterRepository(db),
            ProductRepository(db),
        )

    async def send(self, data: EnquiryIn, user: User | None, ip: str) -> Enquiry:
        await limit("enquiry", ip, 10, 3600)
        if data.product_id:
            p = await self.products.get(data.product_id)
            if p is None or p.status != PublishStatus.published:
                raise ApiError(400, "This piece is no longer available", "productId")
            if data.size and data.size not in [s["size"] for s in p.sizes]:
                raise ApiError(400, "Choose one of the sizes of this piece", "size")
        values = data.model_dump(exclude={"consent"})
        enquiry = await self.repo.add(**values, consent_at=utcnow(), user_id=user.id if user else None)
        await self.db.commit()
        return enquiry

    async def subscribe(self, email: str, ip: str) -> None:
        await limit("newsletter", ip, 10, 3600)
        await self.letters.subscribe(email)
        await self.db.commit()

    async def page(self, status: EnquiryStatus | None, offset: int, limit_: int) -> tuple[list[dict], int]:
        rows, total = await self.repo.page(offset, limit_, *([Enquiry.status == status] if status else []))
        return await self.repo.with_products(rows), total

    async def set_status(self, id_: uuid.UUID, status: EnquiryStatus) -> dict:
        row = await self.repo.change(await self.repo.must_get(id_, "Enquiry"), {"status": status})
        await self.db.commit()
        return (await self.repo.with_products([row]))[0]
