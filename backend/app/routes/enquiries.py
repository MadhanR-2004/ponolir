from typing import Annotated

from fastapi import APIRouter, Depends, Request

from app.core.security import client_ip
from app.routes.deps import MaybeUser
from app.schemas.enquiries import EnquiryIn, EnquiryReceipt, NewsletterIn
from app.services.enquiries import EnquiryService

router = APIRouter(tags=["Enquiries"])
Service = Annotated[EnquiryService, Depends()]


@router.post("/enquiries", response_model=EnquiryReceipt, status_code=201)
async def send(data: EnquiryIn, request: Request, user: MaybeUser, s: Service):
    return await s.send(data, user, client_ip(request))


@router.post("/newsletter", status_code=204)
async def subscribe(data: NewsletterIn, request: Request, s: Service) -> None:
    await s.subscribe(data.email, client_ip(request))
