from sqlalchemy import select

from app.crud.base import Repository
from app.models.content import ContentPage, HomepageSection, SiteSetting
from app.models.enums import PublishStatus


class SectionRepository(Repository[HomepageSection]):
    model = HomepageSection
    order_by = (HomepageSection.sort_order, HomepageSection.id)


class PageRepository(Repository[ContentPage]):
    model = ContentPage
    order_by = (ContentPage.title, ContentPage.id)

    async def published(self, slug: str) -> ContentPage | None:
        p = ContentPage
        return await self.db.scalar(select(p).where(p.slug == slug, p.status == PublishStatus.published))


class SettingRepository(Repository[SiteSetting]):
    model = SiteSetting
