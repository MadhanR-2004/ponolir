# Put it on a real server

## What you need

| Part | Notes |
|---|---|
| PostgreSQL 13 or newer | With daily backups |
| Redis | Shares the request limits between API processes |
| S3-compatible storage and a CDN | For photos: AWS S3, Cloudflare R2 or similar |
| A front server | Nginx, a load balancer or a CDN. It handles https and passes visitors to the website. Without https, browsers do not allow "Use my location" |
| The API | Python, port 8000. **Not reachable from the internet** |
| The website | Node.js, port 3000. Only the front server talks to it |

Visitors only ever reach the website. It passes `/api/v1/...` requests on to the API.

## Settings

The API reads these from the environment or from `backend/.env`:

| Name | Value |
|---|---|
| `PONOLIR_ENVIRONMENT` | `production` |
| `PONOLIR_DATABASE_URL` | `postgresql+asyncpg://user:password@host:5432/ponolir` |
| `PONOLIR_REDIS_URL` | `redis://host:6379/0` |
| `PONOLIR_SECRET_KEY` | A new random value of 32 characters or more, not the one from your computer |
| `PONOLIR_ALLOWED_ORIGINS` | The website's address, for example `["https://www.example.com"]` |
| `PONOLIR_STORAGE` | `s3` |
| `PONOLIR_S3_BUCKET`, `PONOLIR_S3_REGION` | Your bucket |
| `PONOLIR_S3_ENDPOINT_URL` | Only for services other than AWS |
| `PONOLIR_S3_ACCESS_KEY_ID`, `PONOLIR_S3_SECRET_ACCESS_KEY` | A key that can only use this bucket |
| `PONOLIR_MEDIA_BASE_URL` | The CDN address of the bucket |
| `PONOLIR_EMAIL_...` | The email service, see [EMAIL.md](EMAIL.md). Without it nobody can get a sign-in code |
| `PONOLIR_PAYMENT_PROVIDER`, `PONOLIR_RAZORPAY_...` | Online payment, see [PAYMENTS.md](PAYMENTS.md). Without it nobody can pay |

In production the API refuses to start if Redis, S3 storage, https origins or a real secret key is missing.

The website needs two settings. **Set them before `npm run build`**, because the build stores them:

| Name | Value |
|---|---|
| `PONOLIR_API_URL` | Where the website reaches the API, for example `http://127.0.0.1:8000` |
| `PONOLIR_MEDIA_BASE_URL` | The same CDN address as above |

## Photo storage

Admins upload photos from the browser straight to the bucket. The bucket's CORS setting must allow `PUT` with a `Content-Type` header from the website's address. Visitors only need to read photos through the CDN. "Adjust photo" in the admin also reads a photo from there, so the bucket or CDN that serves photos must answer `GET` from the website's address with an `Access-Control-Allow-Origin` header.

## Start it

```bash
# API
cd backend
uv sync --frozen --no-dev
uv run --no-dev alembic upgrade head
uv run --no-dev python -m app.cli load-demo # the first time only: the products and photos kept in backend/demo. Check the prices first
uv run --no-dev python create_admin.py      # the first time only
FORWARDED_ALLOW_IPS=127.0.0.1 uv run --no-dev uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 2 --proxy-headers

# website
cd frontend
npm ci
npm run build
npm start
```

Run both under a service manager such as systemd, so they start again after a crash or a restart. Set `FORWARDED_ALLOW_IPS` to the addresses of your own servers that pass requests to the API; `127.0.0.1` is right when the website runs on the same machine.

## The front server

It must add the visitor's address to the end of `X-Forwarded-For`. In Nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Without a front server, a visitor can fake their address and avoid the per-visitor limits on sign-in codes, messages and newsletter sign-ups. The limits per email and per phone number still apply.

## Every day

- Back up the database: `pg_dump --format=custom ponolir > ponolir.dump`. Try restoring one before the shop opens.
- Remove expired sessions, old codes, and photos that nothing has used for 7 days: `uv run --no-dev python -m app.cli cleanup`.

## Health checks

`/healthz` answers if the API is running. `/readyz` answers if it can also reach the database. Both are on the API, port 8000.

## Each new version

1. Back up the database.
2. Get the new code, then run `uv sync --frozen --no-dev` and `uv run --no-dev alembic upgrade head`.
3. Restart the API.
4. Run `npm ci` and `npm run build`, then restart the website.

The first two migrations cannot be undone with `alembic downgrade`, because that would delete the shop. Restore a backup instead.
