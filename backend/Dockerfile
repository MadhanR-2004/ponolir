# The API. Build and start everything with "docker compose up" in the main folder.
FROM python:3.12-slim-bookworm AS packages
WORKDIR /srv
RUN pip install --no-cache-dir uv==0.14.0
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev

FROM python:3.12-slim-bookworm
WORKDIR /srv
ENV PATH=/srv/.venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN useradd --create-home ponolir && mkdir media && chown ponolir media
COPY --from=packages /srv/.venv .venv
COPY . .
USER ponolir
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
