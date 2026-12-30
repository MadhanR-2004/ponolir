from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert

from app.crud.base import Repository
from app.models.enquiries import Enquiry, NewsletterSubscriber


class EnquiryRepository(Repository[Enquiry]):
    model = Enquiry
    order_by = (Enquiry.created_at.desc(), Enquiry.id)


class NewsletterRepository(Repository[NewsletterSubscriber]):
    model = NewsletterSubscriber
    order_by = (NewsletterSubscriber.created_at.desc(), NewsletterSubscriber.id)

    async def subscribe(self, email: str) -> None:
        await self.db.execute(
            insert(NewsletterSubscriber)
            .values(email=email)
            .on_conflict_do_update(
                index_elements=[NewsletterSubscriber.email], set_={"unsubscribed_at": None, "consent_at": func.now()}
            )
        )
