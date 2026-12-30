# Backend

The API for the shop and the admin screens. To install it, see [docs/SETUP.md](../docs/SETUP.md).

## Folders

| Folder | What it holds |
|---|---|
| `app/routes` | The API addresses. They receive a request, call a service and send the answer |
| `app/schemas` | What each request and answer may contain, and the checks on every field |
| `app/services` | The business rules. Only services save (commit) |
| `app/crud` | The database queries |
| `app/models` | The tables, and the enums in `enums.py` |
| `app/data` | The list of pincodes that fills in the city and state of an address |
| `app/db` | The database connection and shared table parts |
| `app/core` | Settings, errors, security, photo storage, request limits, sending emails and codes |
| `create_admin.py` | Makes an admin login: `uv run python create_admin.py` |
| `app/cli.py` | Commands: `load-demo`, `replace-demo`, `save-demo`, `test-email`, `cleanup`, `openapi` |
| `migrations` | The database's history. `0001` makes the tables, `0002` adds the starting content |
| `demo` | A copy of the shop: products, photos, homepage, pages and settings. No customers or orders |
| `tests` | The tests |
| `docs/DATABASE.md` | Every table and field |

A request goes through `routes → services → crud → models`. Keep each kind of code in its own layer.

## Checks

```bash
uv run ruff check
uv run pytest
```

The tests use a real PostgreSQL. They **delete and remake** two databases on every run: `ponolir_test` and `ponolir_rules_test`. If your password is not `change-me`, say where they are:

```bash
export PONOLIR_TEST_DATABASE_URL=postgresql+asyncpg://ponolir:your-password@localhost:5432/ponolir_test
```

The name must end in `_test`, and the user must be allowed to create databases.

## Add or change a field

1. Update `docs/DATABASE.md`, the model in `app/models` and the schema in `app/schemas`.
2. Let Alembic write the migration, and read it before you run it:

   ```bash
   uv run alembic revision --autogenerate -m "add product note"
   uv run alembic upgrade head
   ```

3. Update the website's copy of the API:

   ```bash
   uv run python -m app.cli openapi > ../frontend/openapi.json
   cd ../frontend && npm run generate
   ```

Alembic finds new and removed tables, columns and links between tables. **Write these by hand** in the migration, because it does not see them: changed column types, checks, indexes, triggers and new enum values. New columns get plain types, so use the shared types from `0001_tables.py` where one fits, such as `name_text` or `short_text`.

Never edit a migration that has already run on a real server. Add a new one.

A test fails if the models and the migrations stop matching.

## Rules worth knowing

- Money is stored in paise as whole numbers. Admins type every price.
- Every value is checked in the website's form, in `app/schemas` and in the database.
- The API uses `camelCase` and refuses fields it does not know.
- The database keeps only a photo's key. The address is added when the answer is sent.
