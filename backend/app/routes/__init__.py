from fastapi import APIRouter

from app.routes import account, admin, auth, enquiries, shop

api = APIRouter(prefix="/api/v1")
for module in (shop, enquiries, auth, account, admin):
    api.include_router(module.router)
