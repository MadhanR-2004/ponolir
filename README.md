# Ponolir

The Ponolir jewellery website: the shop, and the admin screens that run it.

| Part | Built with | Read more |
|---|---|---|
| `backend/` | FastAPI, SQLAlchemy, Alembic, PostgreSQL | [backend/README.md](backend/README.md) |
| `frontend/` | React (Next.js), TypeScript | [frontend/README.md](frontend/README.md) |
| `design/` | The approved mockup. Open the HTML file in a browser | |

## Documents

- [Set it up on your computer](docs/SETUP.md), or [run everything with Docker](docs/DOCKER.md)
- [Put it on a real server](docs/DEPLOYMENT.md)
- [Set up email](docs/EMAIL.md) and [online payment](docs/PAYMENTS.md)
- [Every table and field in the database](backend/docs/DATABASE.md), and [the tables for orders and payments](backend/docs/ORDERS.md)

## Quick start

With PostgreSQL, [uv](https://docs.astral.sh/uv/) and Node.js 22 or newer installed, and an empty database called `ponolir`:

```bash
# first terminal
cd backend
cp .env.example .env                    # then fill in the database password and the secret key
uv sync
uv run alembic upgrade head
uv run python -m app.cli load-demo      # the shop's products, photos and settings
uv run python create_admin.py
uv run uvicorn app.main:app --reload

# second terminal
cd frontend
cp .env.example .env.local
npm ci
npm run dev
```

The shop is at http://localhost:3000, the admin screens at http://localhost:3000/admin, and the list of API addresses at http://localhost:8000/docs. If a step fails, follow [docs/SETUP.md](docs/SETUP.md).

## What the admin can do

Categories and sub-categories, products with photos, sizes, stock, prices and offer prices, collections, new arrivals, every section of the homepage, pages such as Shipping and Care, shop details, orders with packing, tracking, cancelling and refunds, calls and messages, newsletter subscribers and other admins.

## Before the shop opens

- Set up the email service: [docs/EMAIL.md](docs/EMAIL.md). Until then no codes are sent in production, so new customers cannot join and nobody can reset a password. Admins can still sign in with their email and password.
- Choose an SMS service and connect it in `backend/app/core/notify.py`. Until then customers can only sign in with an email address, not a mobile number.
- Write and publish the pages (Privacy, Terms, Shipping, Cancellation and refunds, and the others). Drafts show "not found" to visitors.
- Give every piece a price and stock. A piece without them cannot be bought, and offers "Book a call" instead.
- Set up Razorpay: [docs/PAYMENTS.md](docs/PAYMENTS.md). Until then nobody can pay on a real server.

## Products and photos are not in the code

They live in the database and in `backend/media`, which git leaves out. The folder `backend/demo` holds a copy for a new computer or server:

```bash
cd backend
uv run python -m app.cli save-demo      # puts the shop as it is now into backend/demo; then commit it
uv run python -m app.cli load-demo      # fills a new, empty shop from it
```

`load-demo` refuses when the shop already has products. To delete everything except the admin logins and start again from the newest copy, use `replace-demo`. It asks first, and never works on a real server. The copy has no customers, orders, messages or passwords, so it is not a backup: see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for that.

## Making a change

1. Make a branch: `git switch -c short-name`.
2. Make the change and run the checks for the part you changed (see its README).
3. Push the branch and open a pull request.

Never commit `.env` or `.env.local`. Both are ignored by git.
