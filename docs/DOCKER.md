# Run everything with Docker

Docker starts the website, the API, the database and Redis together. You do not have to install Python, Node.js or PostgreSQL.

| File | What it makes |
|---|---|
| `compose.yaml` | Starts all parts in the right order |
| `backend/Dockerfile` | The API |
| `frontend/Dockerfile` | The website |

It is for your own computer. For a real server, see [DEPLOYMENT.md](DEPLOYMENT.md).

## The first time

You need Docker with Compose 2.24 or newer (`docker compose version`). If Docker says "permission denied", put `sudo` in front of every `docker` command.

1. Stop the website and the API if they already run in a terminal (Ctrl+C). Docker uses the same addresses, 3000 and 8000.
2. Make the settings file, if you do not have one, and put a long random value in `PONOLIR_SECRET_KEY`:

   ```bash
   cp backend/.env.example backend/.env
   ```

3. In the main folder:

   ```bash
   docker compose up --build -d                                # the first time takes a few minutes
   docker compose exec api python -m app.cli load-demo         # the products, photos and settings
   docker compose exec api python create_admin.py              # your admin login
   ```

The shop is at http://localhost:3000 and the admin at http://localhost:3000/admin.

Docker has **its own database and photos**. It does not see or change the ones you use without Docker. `PONOLIR_DATABASE_URL` and `PONOLIR_REDIS_URL` in `backend/.env` are not used here; all other settings are.

## Every day

| To | Command |
|---|---|
| Start | `docker compose up -d` |
| Stop, and keep everything | `docker compose down` |
| Start after a change in the code | `docker compose up --build -d` |
| Start only the backend | `docker compose up --build -d api` |
| See what the API says, sign-in codes included | `docker compose logs -f api` |
| Put the newest demo in, and delete everything else except the admins | `docker compose exec api python -m app.cli replace-demo` |
| **Delete** the Docker database and photos, and start again | `docker compose down -v` |

## If something fails

| Message | What to do |
|---|---|
| `port is already allocated` or `address already in use` | The website or the API still runs outside Docker. Stop it first |
| `backend/.env not found` | Step 2 above |
| `self signed certificate` or `certificate verify failed` while building | The network, often an office firewall, opens secure connections. Build on another network, or ask the network's administrator |
| The API does not start | `docker compose logs tables api` shows the reason |
