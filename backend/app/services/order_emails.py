"""The words of the emails about an order."""

from html import escape

from app.core.config import get_settings
from app.models.orders import Order, OrderItem

BOX = """<div style="background:#fbf8f5;padding:40px 16px;color:#3a3137;font-family:Arial,sans-serif">
<div style="max-width:520px;margin:0 auto">
<p style="font-family:Georgia,serif;font-size:24px;letter-spacing:8px;margin:0 0 32px;text-align:center">PONOLIR</p>
<p style="font-size:16px;line-height:24px;margin:0 0 24px">{intro}</p>
<table style="width:100%;border-collapse:collapse;font-size:14px;line-height:22px">{rows}</table>
<p style="font-size:14px;line-height:22px;margin:24px 0 0">{address}</p>
<p style="font-size:14px;line-height:22px;margin:24px 0 0"><a href="{link}" style="color:#3a3137">See your order</a></p>
</div></div>"""
ROW = '<tr><td style="padding:8px 0;border-top:1px solid #e6dcd5">{}</td>' + (
    '<td style="padding:8px 0;border-top:1px solid #e6dcd5;text-align:right">{}</td></tr>'
)


def rupees(paise: int) -> str:
    """12345600 -> ₹1,23,456"""
    whole, rest = divmod(paise, 100)
    text = str(whole)
    head, tail = text[:-3], text[-3:]
    while head:
        head, tail = head[:-2], f"{head[-2:]},{tail}"
    return f"₹{tail}" + (f".{rest:02d}" if rest else "")


def _write(o: Order, items: list[OrderItem], intro: str) -> tuple[str, str]:
    lines = [
        (f"{i.name}{f', size {i.size}' if i.size else ''} × {i.quantity}", rupees(i.price_paise * i.quantity))
        for i in items
    ]
    lines += [("Shipping", rupees(o.shipping_paise) if o.shipping_paise else "Free"), ("Total", rupees(o.total_paise))]
    to = [o.ship_name, o.ship_line1, o.ship_line2, f"{o.ship_city} {o.ship_pincode}", o.ship_state.value]
    link = f"{get_settings().allowed_origins[0]}/account/orders/{o.order_number}"
    text = "\n".join([intro, "", *(f"{a}: {b}" for a, b in lines), "", *(x for x in to if x), "", link, ""])
    html = BOX.format(
        intro=escape(intro),
        rows="".join(ROW.format(escape(a), escape(b)) for a, b in lines),
        address="<br>".join(escape(x) for x in to if x),
        link=escape(link),
    )
    return text, html


def confirmed(o: Order, items: list[OrderItem]) -> tuple[str, str, str]:
    intro = f"Thank you. We have your payment, and order {o.order_number} is confirmed."
    return f"Your order {o.order_number} is confirmed", *_write(o, items, intro)


def shipped(o: Order, items: list[OrderItem]) -> tuple[str, str, str]:
    number = f", tracking number {o.tracking_number}" if o.tracking_number else ""
    follow = f" Follow it here: {o.tracking_url}" if o.tracking_url else ""
    intro = f"Order {o.order_number} is on its way with {o.courier}{number}.{follow}"
    return f"Your order {o.order_number} is on its way", *_write(o, items, intro)


def cancelled(o: Order, items: list[OrderItem], refund: int) -> tuple[str, str, str]:
    intro = f"Order {o.order_number} is cancelled."
    if refund:
        intro += f" We are sending {rupees(refund)} back the way you paid. Banks usually need 5 to 7 working days."
    return f"Your order {o.order_number} is cancelled", *_write(o, items, intro)
