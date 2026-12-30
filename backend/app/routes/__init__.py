from fastapi import APIRouter

from app.routes import account, admin, auth, enquiries, orders, places, shop

api = APIRouter(prefix="/api/v1")
for module in (shop, places, enquiries, auth, account, orders, admin):
    api.include_router(module.router)
