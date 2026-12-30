# Ponolir database: fields for review

**Status: agreed on 29 December 2026.** `migrations/versions/0001_tables.py` is built from this file. Agree on changes here first.

21 tables: the 14 below, and 7 for the bag, orders and payments in [ORDERS.md](ORDERS.md).

**Main decisions**

- Two roles only: customer and admin.
- No variants. Sizes, stock and price are all in `product`.
- `variant`, `variant_stone` and `inventory_item` are removed.
- No stone field. Stones are described in the product's text.
- The admin chooses the new arrivals.
- The admin types every price. There is no gold-rate pricing.
- Slugs fill themselves in from the name.
- The separate Google title and description fields are removed. Google gets the name and the short description.

**Contents**

- [How the tables connect](#how-the-tables-connect)
- [Fields every table shares](#fields-every-table-shares)
- [Enums](#enums)
- Products: [product](#1-product), [product_image](#2-product_image), [category](#3-category), [collection](#4-collection), [collection_product](#5-collection_product)
- Users: [users](#6-users), [user_session](#7-user_session), [login_otp](#8-login_otp)
- Customer actions: [wishlist_item](#9-wishlist_item), [enquiry](#10-enquiry), [newsletter_subscriber](#11-newsletter_subscriber)
- Website: [homepage_section](#12-homepage_section), [page](#13-page), [site_setting](#14-site_setting)
- [Validation rules](#validation-rules)
- [Decided](#decided)

## How the tables connect

```
category ──< category (sub-categories)
category ──< product ──< product_image
collection ──< collection_product >── product

users ──< user_session
users ──< wishlist_item >── product
users ──< enquiry

On their own: login_otp, homepage_section, page, site_setting, newsletter_subscriber
```

`A ──< B` means one A has many B.

## Fields every table shares

These are not repeated in the tables below.

| Field | Type | Where |
|---|---|---|
| `id` | uuid | Every table except `collection_product` and `wishlist_item` (their two links are the key) and `site_setting` (one row only) |
| `created_at` | date and time | Every table except `collection_product` |
| `updated_at` | date and time | `product`, `product_image`, `category`, `collection`, `users`, `enquiry`, `homepage_section`, `page`, `site_setting` |

## Enums

| Enum | Values |
|---|---|
| `user_role` | customer, admin |
| `occasion` | everyday, gifting, bridal |
| `publish_status` | draft, published, archived |
| `image_role` | gallery, worn |
| `section_type` | hero, ticker, category_grid, product_rail, offers, story, image_band, occasions, commitments |
| `enquiry_kind` | call, general |
| `enquiry_status` | new, contacted, closed |
| `otp_purpose` | login, password_reset |

---

## Products

### 1. product

The most important table. One row holds everything about one piece except its photos.

**Basic details**

| Field | Type | Required | Example | Where it shows |
|---|---|---|---|---|
| `name` | text | Yes | Petal Ring | Everywhere |
| `slug` | text | Automatic | petal-ring | Web address: `/products/petal-ring` |
| `category_id` | link to category | Yes | Rings / Daily wear | Category pages, breadcrumb |
| `short_description` | text | No | One petal, folded over a slim band. | Google and shared links |
| `description` | text | No | One petal, folded over a slim band. Made light enough to wear every day... | "Description". Mention any stones here |
| `care_notes` | text | No | Wipe with a dry cotton cloth after wear... | "Care" |
| `status` | publish_status | Yes | published | Visitors see only published products |

**Sizes and stock**

| Field | Type | Required | Example | Where it shows |
|---|---|---|---|---|
| `sizes` | list | Yes, can be empty | See below | Size buttons. A size with 0 is crossed out |
| `quantity` | number | Yes | 5 | Total in stock. Added up automatically when there are sizes |
| `weight_grams` | number | Yes | 100 | Admin only. The packed parcel with its box, for the delivery charge. 1 to 30000 |

Each size in the list has:

| Part | Type | Required | Example |
|---|---|---|---|
| `size` | text | Yes | 12 |
| `quantity` | number | Yes | 1 |
| `price_paise` | whole number | No | Only when this size has a different price |
| `sale_price_paise` | whole number | No | Offer price, for a size with its own price |

A one-of-a-kind piece has a quantity of 1. Earrings and other pieces without sizes leave the list empty and use only `quantity`.

**Price and offer**

| Field | Type | Required | Example | Where it shows |
|---|---|---|---|---|
| `price_paise` | whole number | No | 2450000 (₹24,500) | Price. Empty = "Price on request" |
| `sale_price_paise` | whole number | No | 2205000 (₹22,050) | Offer price, with "10% off" worked out automatically. Filled = shown in Offers |
| `sale_ends_at` | date and time | No | 31 March 2027 | The offer stops by itself. Empty = no end date |

**Prices are typed in by the admin.** They change only when the admin changes them. Nothing is calculated from a gold rate.

Money is stored in paise to avoid rounding errors. The admin types rupees.

**Where the product appears**

| Field | Type | Required | Example | Where it shows |
|---|---|---|---|---|
| `is_new_arrival` | yes/no | Yes | yes | **Ticked by the admin.** Shows in New arrivals with the "New" badge |
| `new_arrival_order` | number | Yes | 3 | Its place in New arrivals, arranged by the admin. 0 for a freshly ticked piece, so it comes first |
| `occasions` | list of occasion | Yes, can be empty | everyday, gifting | "Shop by moment", filter |

**Filled in by the database**

| Field | Type | Notes |
|---|---|---|
| `search` | search index | Made from the name and descriptions, for the search box |

**Rules**

- To be published, a product needs at least one photo.
- The offer price must be lower than the price.
- The same size cannot be listed twice.
- Products are archived, not deleted, so old orders still make sense.

### 2. product_image

| Field | Type | Required | Notes |
|---|---|---|---|
| `product_id` | link to product | Yes | |
| `image_key` | text | Yes | Where the file is stored. The photo itself is not in the database |
| `image_alt` | text | Yes | Description of the photo for screen readers and search |
| `role` | image_role | Yes | gallery = main photos. worn = the "Worn & to scale" band |
| `caption` | text | No | Words on the photo, such as "Size 12 · 18 mm" |
| `aspect_ratio` | number | No | Shape of its frame on the product page: width divided by height, from 0.4 to 3. Empty means the usual 4:5 |
| `sort_order` | number | Yes | The first is the main photo |

### 3. category

Rings, Earrings and so on, and their sub-categories. A sub-category can have its own, as in Neckwear / Chains / Tulip chain.

| Field | Type | Required | Notes |
|---|---|---|---|
| `parent_id` | link to category | No | Empty = main category |
| `name` | text | Yes | |
| `slug` | text | Automatic | Web address, such as `/shop/rings/daily-wear` |
| `description` | text | No | Shown at the top of the category page |
| `image_key` | text | No | Category photo |
| `image_alt` | text | No | |
| `sort_order` | number | Yes | Also the order in the header menu |
| `is_active` | yes/no | Yes | No = hidden from the website |

The admin adds, edits, reorders and hides categories and sub-categories.

**Rules:** a category cannot be inside itself. A category with products cannot be deleted.

### 4. collection

A hand-picked group, such as "The first twelve".

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | text | Yes | |
| `slug` | text | Automatic | Web address |
| `description` | text | No | |
| `image_key` | text | No | |
| `image_alt` | text | No | |
| `sort_order` | number | Yes | |
| `is_active` | yes/no | Yes | |

### 5. collection_product

| Field | Type | Required | Notes |
|---|---|---|---|
| `collection_id` | link to collection | Yes | |
| `product_id` | link to product | Yes | |
| `sort_order` | number | Yes | |

---

## Users

### 6. users

Customers and admins in one table.

| Field | Type | Required | Notes |
|---|---|---|---|
| `role` | user_role | Yes | Default: customer |
| `name` | text | No | Someone signing in with only a mobile number has no name yet |
| `email` | text | No | Unique, lowercase |
| `email_verified_at` | date and time | No | Set when a code sent to it is entered |
| `phone` | text | No | Unique, stored as +91... |
| `phone_verified_at` | date and time | No | Set when a code sent to it is entered |
| `password_hash` | text | No | Empty for people who only use codes. Never the password itself |
| `is_active` | yes/no | Yes | No = cannot sign in |
| `last_login_at` | date and time | No | |

**Rules:** an email or a phone is required. A password needs an email. An admin must have an email and a password.

Every admin can change everything, including adding other admins.

### 7. user_session

One row for each signed-in browser. The row is deleted on sign-out.

| Field | Type | Required | Notes |
|---|---|---|---|
| `user_id` | link to users | Yes | |
| `token_hash` | text | Yes | Unique. Hash of the browser cookie |
| `expires_at` | date and time | Yes | 30 days for customers, 12 hours for admins |

### 8. login_otp

One-time codes sent by SMS or email. It does not link to `users`, because the first code is sent before the account exists.

| Field | Type | Required | Notes |
|---|---|---|---|
| `destination` | text | Yes | The phone or email the code went to |
| `purpose` | otp_purpose | Yes | |
| `code_hash` | text | Yes | Never the code itself |
| `attempts` | number | Yes | 0 to 5, then the code stops working |
| `expires_at` | date and time | Yes | 5 minutes after sending |
| `used_at` | date and time | No | A code works once |

---

## Customer actions

### 9. wishlist_item

| Field | Type | Required | Notes |
|---|---|---|---|
| `user_id` | link to users | Yes | |
| `product_id` | link to product | Yes | |

Only signed-in people have a wishlist. Anyone else is asked to sign in first.

### 10. enquiry

"Book a call" and messages from the Contact page.

| Field | Type | Required | Notes |
|---|---|---|---|
| `reference_no` | number | Automatic | Starts at 1001. Given to the customer |
| `kind` | enquiry_kind | Yes | |
| `user_id` | link to users | No | Filled if they were signed in |
| `name` | text | Yes | |
| `phone` | text | No | |
| `email` | text | No | |
| `message` | text | No | |
| `preferred_at` | date and time | No | For a call |
| `consent_at` | date and time | Yes | When they agreed to be contacted |
| `status` | enquiry_status | Yes | Default: new |

**Rules:** a phone or an email is required. A call needs a phone.

### 11. newsletter_subscriber

A separate table because people can join without an account.

| Field | Type | Required | Notes |
|---|---|---|---|
| `email` | text | Yes | Unique, lowercase |
| `consent_at` | date and time | Yes | |
| `unsubscribed_at` | date and time | No | |

---

## Website

### 12. homepage_section

One row for each block on the homepage. The admin can add, edit, reorder and hide them.

| Field | Type | Required | Notes |
|---|---|---|---|
| `type` | section_type | Yes | |
| `name` | text | Yes | Shown only in the admin |
| `content` | JSON | Yes | What visitors see now |
| `draft_content` | JSON | No | Changes not published yet |
| `sort_order` | number | Yes | |
| `is_active` | yes/no | Yes | |

What `content` holds for each type. The API checks these fields:

| Type | Fields in `content` |
|---|---|
| hero | eyebrow, title, text, two buttons, background image, top line, bottom line, "Making of" card (image, length, video link) |
| ticker | list of short texts, dark or not |
| category_grid | eyebrow, title, link, which categories |
| product_rail | eyebrow, title, link, how many, and which products: new arrivals or a collection |
| offers | eyebrow, title, link, how many, small print |
| story | eyebrow, title, text, link, two images |
| image_band | eyebrow, title, image |
| occasions | eyebrow, title, and for each tile: occasion, image, link text |
| commitments | eyebrow, title, text, image, list of heading and text |

Every type except hero and image_band also has `background`: pearl, blush, sage, lavender or sandal.

### 13. page

Size guide, Care, Shipping, Returns, The makers, Contact, Privacy, Terms.

| Field | Type | Required | Notes |
|---|---|---|---|
| `title` | text | Yes | |
| `slug` | text | Automatic | Web address, such as `/pages/size-guide` |
| `body` | text | Yes | Can be empty while it is a draft |
| `status` | publish_status | Yes | Default: draft |

### 14. site_setting

Always exactly one row.

| Field | Type | Required | Notes |
|---|---|---|---|
| `store_name` | text | Yes | Ponolir |
| `company_name` | text | Yes | Ponolir |
| `tagline` | text | No | Footer text |
| `phone` | text | No | |
| `email` | text | No | |
| `price_note` | text | No | "Delivery charge added at checkout" |
| `trust_line` | list of text | Yes | Can be an empty list. "Certified stones" |
| `material_text` | text | No | "Material" on product pages |
| `shipping_text` | text | No | "Shipping" on product pages |
| `newsletter_text` | text | No | "One quiet note each month." |
| `footer_menu` | JSON | Yes | Can be an empty list. Footer columns and their links |
| `shipping_fee_paise` | whole number | Yes | For all states, or for all but `home_state`. 0 = free |
| `home_state` | indian_state | No | The state with its own shipping price. Empty = one price for India |
| `home_shipping_fee_paise` | whole number | No | Shipping inside `home_state`. Filled together with it |
| `free_shipping_above_paise` | whole number | No | Orders of this amount or more ship free |
| `gst_rate` | decimal | Yes | Percent, already inside the prices. 0 = not shown |
| `hsn_code` | text | No | 4 to 8 digits |
| `gstin` | text | No | GST number of the shop |

---

## Validation rules

Each rule is checked in three places: the website form, the API and the database.

| Value | Rule |
|---|---|
| Names and titles | 1 to 200 characters |
| Short texts (photo descriptions, captions, short description, tagline) | Up to 300 characters |
| Long texts (descriptions, page body) | Up to 20,000 characters |
| Slug | Made from the name. Small letters, digits and single hyphens. If it is taken, a number is added: `petal-ring-2` |
| Email | Valid address, lowercase, up to 254 characters |
| Phone | Valid number with country code. +91 is added if missing |
| Password | At least 10 characters for customers, 12 for admins. The database sees only the hash |
| Price | More than 0 |
| Quantity | 0 or more |
| Links | A page on this site, or https, mail or phone links |
| Images | JPG, PNG, WebP or AVIF, up to 15 MB |

---

## Decided

| Question | Decision |
|---|---|
| Can a size have its own price? | Yes, optional |
| HUID numbers | Later |
| Metal, purity and weight | Taken out for now. Describe them in the text of a product when needed |
| Enquiries | Kept for calls and messages. Pieces are bought, so an enquiry no longer names a product |

**Left out on purpose:** coupons, returns, HUID numbers, and a history of admin changes.
