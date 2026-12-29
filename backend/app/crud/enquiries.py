from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from app.crud.base import Repository
from app.models.enquiries import Enquiry, NewsletterSubscriber
from app.models.products import Product


class EnquiryRepository(Repository[Enquiry]):
    model = Enquiry
    order_by = (Enquiry.created_at.desc(), Enquiry.id)

    async def with_products(self, enquiries) -> list[dict]:
        ids = {e.product_id for e in enquiries if e.product_id}
        rows = await self.db.execute(select(Product.id, Product.name, Product.slug).where(Product.id.in_(ids)))
        products = {r.id: r for r in rows}
        out = []
        for e in enquiries:
            p = products.get(e.product_id)
            names = {"product_name": p.name if p else None, "product_slug": p.slug if p else None}
            out.append({c.key: getattr(e, c.key) for c in Enquiry.__table__.columns} | names)
        return out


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
