import uuid
from datetime import datetime

from sqlalchemy import FetchedValue, Numeric
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, Created, Id, Paise, Timestamps, enum, fk
from app.models.enums import IndianState, OrderStatus, PaymentGateway, PaymentStatus, RefundStatus


class Address(Timestamps, Base):
    __tablename__ = "address"
    id: Mapped[Id]
    user_id: Mapped[uuid.UUID] = fk("users.id", "CASCADE")
    name: Mapped[str]
    phone: Mapped[str]
    line1: Mapped[str]
    line2: Mapped[str | None]
    city: Mapped[str]
    state: Mapped[IndianState] = mapped_column(enum(IndianState, "indian_state"))
    pincode: Mapped[str]
    is_default: Mapped[bool] = mapped_column(default=False)


class CartItem(Timestamps, Base):
    __tablename__ = "cart_item"  # no price: the bag always shows today's price
    id: Mapped[Id]
    user_id: Mapped[uuid.UUID] = fk("users.id", "CASCADE")
    product_id: Mapped[uuid.UUID] = fk("product.id", "CASCADE")
    size: Mapped[str | None]
    quantity: Mapped[int]


class Order(Timestamps, Base):
    __tablename__ = "orders"
    id: Mapped[Id]
    order_number: Mapped[str] = mapped_column(server_default=FetchedValue())
    user_id: Mapped[uuid.UUID] = fk("users.id")
    status: Mapped[OrderStatus] = mapped_column(enum(OrderStatus, "order_status"), default=OrderStatus.pending_payment)
    request_key: Mapped[uuid.UUID]
    # Unpaid orders are cancelled at this time. It stays set after that, and is emptied when a person cancels.
    expires_at: Mapped[datetime | None]
    subtotal_paise: Mapped[Paise]
    shipping_paise: Mapped[Paise]
    total_paise: Mapped[Paise]
    tax_paise: Mapped[Paise]
    email: Mapped[str | None]
    ship_name: Mapped[str]
    ship_phone: Mapped[str]
    ship_line1: Mapped[str]
    ship_line2: Mapped[str | None]
    ship_city: Mapped[str]
    ship_state: Mapped[IndianState] = mapped_column(enum(IndianState, "indian_state"))
    ship_pincode: Mapped[str]
    courier: Mapped[str | None]
    tracking_number: Mapped[str | None]
    tracking_url: Mapped[str | None]
    invoice_number: Mapped[str | None]
    admin_note: Mapped[str | None]


class OrderItem(Created, Base):
    __tablename__ = "order_item"  # a copy of what was bought, as it was that day
    id: Mapped[Id]
    order_id: Mapped[uuid.UUID] = fk("orders.id", "CASCADE")
    product_id: Mapped[uuid.UUID] = fk("product.id")
    name: Mapped[str]
    size: Mapped[str | None]
    image_key: Mapped[str | None]
    price_paise: Mapped[Paise]
    quantity: Mapped[int]
    gst_rate: Mapped[float] = mapped_column(Numeric(4, 2, asdecimal=False), default=0)
    hsn_code: Mapped[str | None]
    sort_order: Mapped[int] = mapped_column(default=0)


class Payment(Timestamps, Base):
    __tablename__ = "payment"
    id: Mapped[Id]
    order_id: Mapped[uuid.UUID] = fk("orders.id")
    gateway: Mapped[PaymentGateway] = mapped_column(enum(PaymentGateway, "payment_gateway"))
    gateway_order_id: Mapped[str]
    gateway_payment_id: Mapped[str | None]
    status: Mapped[PaymentStatus] = mapped_column(enum(PaymentStatus, "payment_status"), default=PaymentStatus.created)
    amount_paise: Mapped[Paise]
    method: Mapped[str | None]
    error: Mapped[str | None]
    paid_at: Mapped[datetime | None]


class Refund(Timestamps, Base):
    __tablename__ = "refund"
    id: Mapped[Id]
    payment_id: Mapped[uuid.UUID] = fk("payment.id")
    amount_paise: Mapped[Paise]
    status: Mapped[RefundStatus] = mapped_column(enum(RefundStatus, "refund_status"), default=RefundStatus.pending)
    gateway_refund_id: Mapped[str | None]
    reason: Mapped[str]
    made_by: Mapped[uuid.UUID | None] = fk("users.id")


class OrderEvent(Created, Base):
    __tablename__ = "order_event"  # only ever added to
    id: Mapped[Id]
    order_id: Mapped[uuid.UUID] = fk("orders.id", "CASCADE")
    status: Mapped[OrderStatus] = mapped_column(enum(OrderStatus, "order_status"))
    note: Mapped[str | None]
    user_id: Mapped[uuid.UUID | None] = fk("users.id")
