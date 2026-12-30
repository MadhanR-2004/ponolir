import uuid
from datetime import datetime
from typing import Annotated

from pydantic import Field, StringConstraints

from app.models.enums import (
    IndianState,
    OrderStatus,
    PaymentGateway,
    PaymentStatus,
    RefundStatus,
)
from app.schemas.base import ApiModel, Email, Image, Message, Money, Out, Phone, Text, partial

Quantity = Annotated[int, Field(ge=1, le=10)]
Pincode = Annotated[str, StringConstraints(pattern=r"^[1-9][0-9]{5}$")]
OrderNumber = Annotated[str, StringConstraints(pattern=r"^PON-[0-9]{6,12}$")]
GatewayRef = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,64}$")]
TrackingLink = Annotated[str, StringConstraints(max_length=500, pattern=r"^https://\S+$")]


# ---- addresses
class AddressIn(ApiModel):
    name: Text
    phone: Phone
    line1: Text
    line2: Text | None = None
    city: Text
    state: IndianState
    pincode: Pincode
    is_default: bool = False


AddressPatch = partial(AddressIn, "AddressPatch")


class AddressOut(Out):
    id: uuid.UUID
    name: str
    phone: str
    line1: str
    line2: str | None
    city: str
    state: IndianState
    pincode: str
    is_default: bool


# ---- bag
class CartLineIn(ApiModel):
    product_id: uuid.UUID
    size: Text | None = None
    quantity: Quantity = 1


class CartIn(ApiModel):
    items: list[CartLineIn] = Field(max_length=50)


class CartQuantity(ApiModel):
    quantity: Quantity


class CartLine(Out):
    id: uuid.UUID | None = Field(description="Empty for a visitor's bag, which is only kept in the browser")
    product_id: uuid.UUID
    name: str
    slug: str
    size: str | None
    image: Image | None
    price_paise: int | None
    list_price_paise: int | None
    quantity: int
    most: int = Field(description="How many can be bought now")
    problem: str | None = Field(description="Why this line cannot be bought as it is")


class CartOut(Out):
    items: list[CartLine]
    subtotal_paise: int
    shipping_paise: int = Field(description="Without an address: the most it can be")
    shipping_from_paise: int = Field(
        description="The least it can be. The same as shippingPaise once the address is known"
    )
    total_paise: int
    address_id: uuid.UUID | None = Field(description="The address these amounts are for")
    ready: bool = Field(description="True when everything in the bag can be bought")


# ---- orders
class OrderIn(ApiModel):
    request_key: uuid.UUID = Field(description="Made by the browser once for each checkout; repeating it is safe")
    address_id: uuid.UUID
    email: Email | None = None
    total_paise: Money = Field(description="The total the customer saw. A different total is refused")


class PayOut(Out):
    """What the payment window needs."""

    gateway: PaymentGateway
    public_key: str | None
    gateway_order_id: str
    amount_paise: int
    seconds_left: int
    name: str
    email: str | None
    phone: str


class PaidIn(ApiModel):
    """What the payment window hands back after a payment."""

    gateway_order_id: GatewayRef
    payment_id: GatewayRef
    signature: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]


class PretendIn(ApiModel):
    gateway_order_id: GatewayRef
    accept: bool


class OrderItemOut(Out):
    product_id: uuid.UUID
    slug: str | None
    name: str
    size: str | None
    image: Image | None
    price_paise: int
    quantity: int


class OrderStep(Out):
    status: OrderStatus
    created_at: datetime


class RefundOut(Out):
    amount_paise: int
    status: RefundStatus
    created_at: datetime


class OrderRow(Out):
    id: uuid.UUID
    order_number: str
    status: OrderStatus
    total_paise: int
    created_at: datetime
    ship_name: str
    ship_city: str
    courier: str | None
    tracking_number: str | None
    tracking_url: str | None
    items: list[OrderItemOut]


class OrderOut(OrderRow):
    subtotal_paise: int
    shipping_paise: int
    tax_paise: int
    email: str | None
    ship_phone: str
    ship_line1: str
    ship_line2: str | None
    ship_state: IndianState
    ship_pincode: str
    invoice_number: str | None
    expires_at: datetime | None
    payment_method: str | None
    payment_error: str | None
    steps: list[OrderStep]
    refunds: list[RefundOut]


# ---- the admin
class PaymentRow(Out):
    id: uuid.UUID
    gateway: PaymentGateway
    gateway_order_id: str
    gateway_payment_id: str | None
    status: PaymentStatus
    amount_paise: int
    method: str | None
    error: str | None
    paid_at: datetime | None


class RefundRow(RefundOut):
    id: uuid.UUID
    reason: str
    gateway_refund_id: str | None


class EventRow(OrderStep):
    note: str | None
    by: str | None


class OrderAdminOut(OrderOut):
    user_id: uuid.UUID
    admin_note: str | None
    refundable_paise: int
    next: OrderStatus | None = Field(description="The step that comes after this one")
    can_cancel: bool
    payments: list[PaymentRow]
    refunds: list[RefundRow]
    events: list[EventRow]


class OrderPatch(ApiModel):
    status: OrderStatus = None
    courier: Text | None = None
    tracking_number: Text | None = None
    tracking_url: TrackingLink | None = None
    admin_note: Message | None = None


class CancelIn(ApiModel):
    reason: Text


class RefundIn(ApiModel):
    amount_paise: Money
    reason: Text
