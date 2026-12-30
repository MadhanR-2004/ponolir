"""The bag, addresses, orders and payments of a customer. Buying needs an account."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Request

from app.core.errors import ApiError, not_found
from app.core.payments import PretendGateway, get_gateway
from app.core.ratelimit import limit
from app.core.security import client_ip
from app.models.orders import Order
from app.routes.deps import SignedIn
from app.schemas.base import Page, Paging
from app.schemas.orders import (
    AddressIn,
    AddressOut,
    AddressPatch,
    CartIn,
    CartOut,
    CartQuantity,
    OrderIn,
    OrderNumber,
    OrderOut,
    OrderRow,
    PaidIn,
    PayOut,
    PretendIn,
)
from app.services.cart import AddressService, CartService
from app.services.orders import OrderService
from app.services.payments import PaymentService

router = APIRouter()
Cart = Annotated[CartService, Depends()]
Addresses = Annotated[AddressService, Depends()]
Orders = Annotated[OrderService, Depends()]
Payments = Annotated[PaymentService, Depends()]
B, A, O, M = ["Bag"], ["My addresses"], ["My orders"], ["Payments"]  # noqa: E741


# ---- bag
@router.post("/cart/quote", tags=B)
async def quote_cart(data: CartIn, request: Request, s: Cart) -> CartOut:
    """Today's prices for a visitor's bag, which is kept in the browser. Nothing is saved."""
    await limit("quote", client_ip(request), 300, 600)
    return await s.quote(data)


@router.get("/account/cart", tags=B)
async def show_cart(
    user: SignedIn, s: Cart, address_id: Annotated[uuid.UUID | None, Query(alias="addressId")] = None
) -> CartOut:
    """With an address, the shipping is exact."""
    return await s.show(user, address_id)


@router.post("/account/cart", tags=B)
async def add_to_cart(data: CartIn, user: SignedIn, s: Cart) -> CartOut:
    return await s.add(user, data)


@router.patch("/account/cart/{id}", tags=B)
async def change_cart(id: uuid.UUID, data: CartQuantity, user: SignedIn, s: Cart) -> CartOut:
    return await s.set_quantity(user, id, data.quantity)


@router.delete("/account/cart/{id}", tags=B)
async def remove_from_cart(id: uuid.UUID, user: SignedIn, s: Cart) -> CartOut:
    return await s.remove(user, id)


# ---- addresses
@router.get("/account/addresses", response_model=list[AddressOut], tags=A)
async def addresses(user: SignedIn, s: Addresses):
    return await s.all(user)


@router.post("/account/addresses", response_model=AddressOut, status_code=201, tags=A)
async def add_address(data: AddressIn, user: SignedIn, s: Addresses):
    return await s.create(user, data)


@router.patch("/account/addresses/{id}", response_model=AddressOut, tags=A)
async def edit_address(id: uuid.UUID, data: AddressPatch, user: SignedIn, s: Addresses):
    return await s.update(user, id, data)


@router.delete("/account/addresses/{id}", status_code=204, tags=A)
async def delete_address(id: uuid.UUID, user: SignedIn, s: Addresses) -> None:
    """Orders keep their own copy of the address."""
    await s.remove(user, id)


# ---- orders
@router.get("/account/orders", tags=O)
async def my_orders(user: SignedIn, p: Annotated[Paging, Depends()], s: Orders) -> Page[OrderRow]:
    items, total = await s.page(p.offset, p.limit, Order.user_id == user.id)
    return Page[OrderRow](items=items, total=total, page=p.page, limit=p.limit)


@router.post("/account/orders", status_code=201, tags=O)
async def place_order(data: OrderIn, user: SignedIn, s: Payments) -> OrderOut:
    """Orders everything in the bag and keeps the pieces aside until it is paid. Then call /pay."""
    return await s.place(user, data)


@router.get("/account/orders/{number}", tags=O)
async def my_order(number: OrderNumber, user: SignedIn, s: Orders) -> OrderOut:
    return await s.show(await s.mine(user, number))


@router.post("/account/orders/{number}/cancel", tags=O)
async def cancel_my_order(number: OrderNumber, user: SignedIn, s: Payments) -> OrderOut:
    """Only while it is not paid."""
    return await s.cancel_mine(user, number)


# ---- payments
@router.post("/account/orders/{number}/pay", tags=M)
async def pay_order(number: OrderNumber, user: SignedIn, s: Payments) -> PayOut:
    """What the payment window needs. Calling it again gives the same payment, for another try."""
    return await s.start(user, number)


@router.post("/account/orders/{number}/paid", tags=M)
async def order_paid(number: OrderNumber, data: PaidIn, user: SignedIn, s: Payments) -> OrderOut:
    return await s.paid(user, number, data)


@router.post("/account/orders/{number}/check", tags=M)
async def check_order(number: OrderNumber, user: SignedIn, s: Payments) -> OrderOut:
    """Asks the payment service whether the order is paid."""
    return await s.check(user, number)


@router.post("/payments/webhook", status_code=204, tags=M)
async def payment_webhook(
    request: Request, s: Payments, x_razorpay_signature: Annotated[str, Header(max_length=200)] = ""
) -> None:
    """Called by the payment service itself, so a payment is noticed even when the customer's browser was closed."""
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > 256 * 1024:
            raise ApiError(400, "This is too large")
    await s.hear(bytes(body), x_razorpay_signature)


@router.post("/payments/pretend", tags=M)
async def pretend_payment(data: PretendIn, user: SignedIn, s: Payments) -> PaidIn:
    """Development only: accepts or declines a pretend payment, as the customer would in a real payment window."""
    if not isinstance(gateway := get_gateway(), PretendGateway):
        raise not_found("Page")
    payment = await s.payments.by_gateway_order(data.gateway_order_id)
    if payment is None:
        raise not_found("Payment")
    id_, signature = gateway.finish(payment.gateway_order_id, payment.amount_paise, data.accept)
    return PaidIn(gateway_order_id=payment.gateway_order_id, payment_id=id_, signature=signature)
