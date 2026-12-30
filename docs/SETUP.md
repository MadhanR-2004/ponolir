# Set it up on your computer

These steps are for Ubuntu. On macOS or Windows (WSL), only the installation in step 1 differs.

## 1. Install the tools

| Tool | Version | How |
|---|---|---|
| PostgreSQL | 13 or newer | `sudo apt install postgresql` |
| uv | any recent | See [the uv website](https://docs.astral.sh/uv/getting-started/installation/). It also downloads Python 3.12 if you do not have it |
| Node.js | 22 or newer | See [the Node.js website](https://nodejs.org/en/download) |

Redis and photo storage in the cloud are not needed on your own computer.

## 2. Make the database

```bash
sudo -u postgres createuser --createdb --pwprompt ponolir    # choose a password
sudo -u postgres createdb --owner=ponolir ponolir
```

`--createdb` lets the tests make their own databases. Leave it out on a real server.

## 3. Start the backend

```bash
cd backend
cp .env.example .env
```

Change two lines in `.env`:

- `PONOLIR_DATABASE_URL`: replace `change-me` with the password from step 2. If it contains characters such as `@`, `/` or `#`, write them URL-encoded (`@` becomes `%40`).
- `PONOLIR_SECRET_KEY`: a long random value. Make one with `python3 -c "import secrets; print(secrets.token_urlsafe(48))"`.

Then:

```bash
uv sync                                 # installs the packages
uv run alembic upgrade head             # makes the tables and the starting content
uv run python -m app.cli load-demo      # the products, photos and settings kept in backend/demo
uv run python create_admin.py   # asks for a name, an email and a password of 12 characters or more
uv run uvicorn app.main:app --reload    # keeps running; stop it with Ctrl+C
```

Check it: http://localhost:8000/readyz should show `{"status":"ok"}`.

## 4. Start the website

In a second terminal:

```bash
cd frontend
cp .env.example .env.local
npm ci
npm run dev
```

Open http://localhost:3000 for the shop, and http://localhost:3000/admin to sign in as the admin from step 3.

## 5. Try signing in as a customer

Until you set up email, sign-in codes are not sent. They appear in the backend's terminal, in a line that starts with `DEVELOPMENT ONLY`. To send real emails, follow [EMAIL.md](EMAIL.md). Codes for mobile numbers always appear in the terminal.

## 6. Try buying something

Give a product a price and stock, then buy it. Until you set up Razorpay, a pretend payment window opens and no real money moves. To connect Razorpay, follow [PAYMENTS.md](PAYMENTS.md).

## If something goes wrong

| What you see | What to do |
|---|---|
| `password authentication failed` | The password in `PONOLIR_DATABASE_URL` is not the one from step 2 |
| `role "ponolir" does not exist`, or `gen_random_uuid() does not exist` | You may have more than one PostgreSQL. `pg_lsclusters` lists them with their ports. Use one of version 13 or newer: add `-p` and its port to both commands in step 2, and put that port in `PONOLIR_DATABASE_URL` |
| `relation "..." does not exist` | Run `uv run alembic upgrade head` |
| `PONOLIR_SECRET_KEY must be at least 32 characters` | Make a longer key as shown in step 3 |
| `This shop already has products, so nothing was added` | `load-demo` fills only an empty shop, so that it can never overwrite products. To delete everything except the admins and load the newest demo: `uv run python -m app.cli replace-demo` |
| The website opens but shows an error or no products | Check that the backend is running on port 8000 |
| Photos do not load | `PONOLIR_MEDIA_BASE_URL` must be the same in `backend/.env` and `frontend/.env.local` |

To start again with an empty shop, stop the backend, then delete and remake the database. **This deletes everything in it:**

```bash
sudo -u postgres dropdb ponolir
sudo -u postgres createdb --owner=ponolir ponolir
cd backend && uv run alembic upgrade head
```
