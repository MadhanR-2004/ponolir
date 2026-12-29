from app.core.errors import not_found
from app.crud.content import PageRepository, SettingRepository
from app.db.session import DB
from app.models.content import ContentPage, SiteSetting
from app.models.enums import PublishStatus
from app.schemas.base import Button
from app.schemas.content import FooterColumn, SettingsIn, SettingsOut, SettingsPatch, SiteInfo
from app.services.base import CrudService, merged
from app.services.categories import CategoryService


class PageService(CrudService[ContentPage]):
    repository, what, slug_from = PageRepository, "Page", "title"

    async def update(self, id_, data):
        row = await self.repo.change(await self.get(id_), data.model_dump(exclude_unset=True))
        await self.db.commit()
        return row

    async def published(self, slug: str) -> ContentPage:
        page = await self.repo.published(slug)
        if page is None:
            raise not_found("Page")
        return page


class SiteService:
    def __init__(self, db: DB):
        self.db, self.repo, self.pages, self.categories = (
            db,
            SettingRepository(db),
            PageRepository(db),
            CategoryService(db),
        )

    async def settings(self) -> SiteSetting:
        return await self.repo.must_get(1, "Site settings")

    async def update(self, patch: SettingsPatch) -> SiteSetting:
        row = await self.settings()
        data = merged(SettingsIn, {f: getattr(row, f) for f in SettingsIn.model_fields}, patch)
        await self.repo.change(row, data.model_dump(include=patch.model_fields_set))
        await self.db.commit()
        return row

    async def info(self) -> SiteInfo:
        """The menu and settings, needed on every page. Links to pages that are not published are left out."""
        tree = await self.categories.tree()
        menu = [Button(label=c.name, url=f"/shop/{c.path}") for c in tree if c.product_count]
        live = {f"/pages/{p.slug}" for p in await self.pages.all(ContentPage.status == PublishStatus.published)}
        settings = SettingsOut.model_validate(await self.settings())
        columns = []
        for c in settings.footer_menu:
            links = [x for x in c.links if not x.url.startswith("/pages/") or x.url in live]
            if links:
                columns.append(FooterColumn(heading=c.heading, links=links))
        settings.footer_menu = columns
        return SiteInfo(menu=[*menu, Button(label="Collections", url="/collections")], settings=settings)
