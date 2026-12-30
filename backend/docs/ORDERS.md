# Orders and payments: the tables

**Status: built on 30 December 2026** by `migrations/versions/0004_orders.py`. The other tables are in [DATABASE.md](DATABASE.md). How to connect Razorpay is in [PAYMENTS.md](../../docs/PAYMENTS.md).

7 tables. **Main decisions**

- Customers sign in to buy. A visitor can fill a bag first.
- Online payment only. No cash on delivery.
- No returns for now. An admin can still cancel an order before it is sent, and send back part or all of the money.
- "Book a call" and the contact form stay.
- Shipping has a price inside the shop's own state and a price for other states, both in Settings. The state of the address decides. Addresses are in India only.

## How it works

1. The customer adds pieces to the bag and signs in to check out.
2. The API works out the prices itself, takes the pieces out of stock, and saves the order as `pending_payment`.
3. The API asks the payment gateway for a payment of exactly that amount. The customer pays in the gateway's window. Card and UPI details never reach our server.
4. The gateway tells our server that the money arrived (a webhook), and our server also asks the gateway itself. Then the order becomes `confirmed`.
5. The admin packs and ships it, and types in the tracking number. The customer sees each step and gets an email.
6. An order that is not paid within 30 minutes is cancelled by itself, and the pieces go back into stock.

```
pending_payment ──> confirmed ──> packed ──> shipped ──> delivered
       └──────────────┴────────────┴──> cancelled
```

## How the tables connect

```
users ──< address
users ──< cart_item >── product
users ──< orders ──< order_item >── product
                 ──< payment ──< refund
                 ──< order_event
```

`A ──< B` means one A has many B.

As in the other tables, each row has an `id` (uuid) and `created_at`. Rows that can change also have `updated_at`. Money is in paise.

## Enums

| Enum | Values |
|---|---|
| `order_status` | pending_payment, confirmed, packed, shipped, delivered, cancelled |
| `payment_gateway` | razorpay, test (a pretend payment, for development only) |
| `payment_status` | created, captured, failed |
| `refund_status` | pending, processed, failed |
| `indian_state` | The 36 states and union territories |

---

## The tables

### 1. address

Saved addresses of a customer. Changing one never changes an old order.

| Field | Type | Required | Notes |
|---|---|---|---|
| `user_id` | link to users | Yes | |
| `name` | text | Yes | Who receives the parcel |
| `phone` | text | Yes | For the courier |
| `line1` | text | Yes | House and street |
| `line2` | text | No | Area, landmark |
| `city` | text | Yes | |
| `state` | indian_state | Yes | Decides which GST applies |
| `pincode` | text | Yes | 6 digits |
| `is_default` | yes/no | Yes | At most one for each customer |

The form fills in the city and state from the pincode, or from the customer's position when they press "Use my location". Both can still be changed. The list of pincodes is a file, [app/data/pincodes.csv](../app/data/README.md), on our own server: a customer's position is used once, is not saved, and never goes to another company. From a position the closest pincode is often not the right one, so the customer picks it.

### 2. cart_item

The bag of a signed-in customer. Before sign-in the bag is kept in the browser, and is added here at sign-in.

| Field | Type | Required | Notes |
|---|---|---|---|
| `user_id` | link to users | Yes | |
| `product_id` | link to product | Yes | |
| `size` | text | No | For pieces with sizes |
| `quantity` | number | Yes | 1 to 10 |

One row for each customer, product and size. No price is stored: the bag always shows today's price.

### 3. orders

Named `orders` because `order` is reserved in SQL.

**The order**

| Field | Type | Required | Notes |
|---|---|---|---|
| `order_number` | text | Automatic | The number people use, such as PON-000123 |
| `user_id` | link to users | Yes | An account with orders cannot be deleted |
| `status` | order_status | Yes | Starts as pending_payment |
| `request_key` | uuid | Yes | Made by the browser. A double click cannot create two orders |
| `expires_at` | date and time | No | When an unpaid order is cancelled |

**Money**

| Field | Type | Required | Notes |
|---|---|---|---|
| `subtotal_paise` | whole number | Yes | All the pieces together |
| `shipping_paise` | whole number | Yes | 0 = free |
| `total_paise` | whole number | Yes | Always subtotal + shipping. The database checks this |
| `tax_paise` | whole number | Yes | The GST that is already inside the total |

**Where it goes: a copy, taken when the order is placed**

| Field | Type | Required | Notes |
|---|---|---|---|
| `email` | text | No | For the order emails |
| `ship_name`, `ship_phone` | text | Yes | |
| `ship_line1`, `ship_line2` | text | Yes, No | |
| `ship_city`, `ship_state`, `ship_pincode` | text | Yes | |

**Delivery and invoice**

| Field | Type | Required | Notes |
|---|---|---|---|
| `courier` | text | No | Needed to mark it as shipped |
| `tracking_number` | text | No | |
| `tracking_url` | link | No | |
| `invoice_number` | text | No | Given when the order is confirmed, such as 26-27/00001. Without gaps, and starting again each April |
| `admin_note` | text | No | Only admins see it |

### 4. order_item

A copy of what was bought. If the product's name, photo or price changes later, the order stays as it was.

| Field | Type | Required | Notes |
|---|---|---|---|
| `order_id` | link to orders | Yes | |
| `product_id` | link to product | Yes | Products are archived, not deleted, so this always works |
| `name` | text | Yes | Copy |
| `size` | text | No | Copy |
| `image_key` | text | No | Copy |
| `price_paise` | whole number | Yes | What one piece cost that day |
| `quantity` | number | Yes | 1 to 10 |
| `gst_rate` | decimal | Yes | Percent, as it was that day |
| `hsn_code` | text | No | Tax code printed on the invoice |

### 5. payment

One row for each payment opened at the gateway. A customer can try several times inside the same one, so an order normally has one row.

| Field | Type | Required | Notes |
|---|---|---|---|
| `order_id` | link to orders | Yes | |
| `gateway` | payment_gateway | Yes | Another gateway is one more value |
| `gateway_order_id` | text | Yes | The gateway's own number. Used once only |
| `gateway_payment_id` | text | No | Known after paying. Used once only, so one payment is never counted twice |
| `status` | payment_status | Yes | |
| `amount_paise` | whole number | Yes | Must equal the order's total |
| `method` | text | No | upi, card, netbanking... as the gateway reports it |
| `error` | text | No | Why it failed |
| `paid_at` | date and time | No | |

### 6. refund

One payment can be refunded in parts.

| Field | Type | Required | Notes |
|---|---|---|---|
| `payment_id` | link to payment | Yes | |
| `amount_paise` | whole number | Yes | All refunds together never exceed the payment |
| `status` | refund_status | Yes | |
| `gateway_refund_id` | text | No | |
| `reason` | text | Yes | |
| `made_by` | link to users | No | The admin. Empty = automatic |

### 7. order_event

The history of an order. Rows are only added, never changed. It gives the customer's "Ordered, Shipped, Delivered" line, and shows who did what.

| Field | Type | Required | Notes |
|---|---|---|---|
| `order_id` | link to orders | Yes | |
| `status` | order_status | Yes | The new status |
| `note` | text | No | For example why it was cancelled |
| `user_id` | link to users | No | Who did it. Empty = automatic |

---

## Changes to existing tables

| Table | Change |
|---|---|
| `product` | None. A piece can be bought when it has a price and is in stock |
| `site_setting` | New: `shipping_fee_paise`, `free_shipping_above_paise`, `gst_rate`, `hsn_code`, `gstin` |
| `enquiry` | Kept for calls and messages. `product_id`, `size` and the kind `product` are removed |

## Rules that keep it safe

- The price always comes from our database, never from the browser.
- The product row is locked while an order is placed, so two people cannot buy the last piece.
- An order is confirmed only by a message with a valid gateway signature, or by the gateway's answer to our own question. The customer's browser saying "paid" is not enough.
- The amount must be exactly the order's total.
- Unpaid orders, and refunds that did not go out, are looked at every minute. A refund that is asked for twice is paid once.
- The same message can arrive twice and changes nothing the second time.
- A status can only move along the arrows shown above.
- If money arrives after an order was cancelled, the order is confirmed when the pieces are still there. Otherwise the money is refunded automatically.

## Why it scales

- Lists use indexes: orders by customer, by status and by date.
- Orders keep their own copies, so old orders never need the current product data.
- Payments are separate from orders. A second gateway changes one part of the code.
- New features are additions, and nothing here has to be rebuilt:

| Later | What is added |
|---|---|
| Coupons | A `coupon` table, and `discount_paise` on `orders` |
| Several parcels for one order | A `shipment` table |
| Customers asking for returns online | A `return_request` table |
| Reviews | A `review` table, linked to `order_item` |
