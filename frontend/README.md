# Frontend

The shop and the admin screens. To install it, see [docs/SETUP.md](../docs/SETUP.md). The backend must be running.

## Folders

| Folder | What it holds |
|---|---|
| `src/app/(shop)` | The shop's pages |
| `src/app/admin` | The admin screens |
| `src/components` | The parts the shop's pages are built from |
| `src/admin` | The parts the admin screens are built from |
| `src/lib` | Reading the shop, filters, form checks, prices, sign-in, the wishlist |
| `src/styles` | The design. Colours and fonts are at the top of `base.css` |
| `src/fonts` | The fonts and their licences |
| `src/api` | Made from the backend by `npm run generate`. **Do not edit by hand** |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Runs the website and reloads it when you change a file |
| `npm test` | Runs the tests |
| `npm run typecheck` | Checks the types |
| `npm run build`, `npm start` | Builds and runs the real version |
| `npm run generate` | Remakes `src/api` from `openapi.json` |

Run `npm test`, `npm run typecheck` and `npm run build` before you open a pull request.

## After the backend's API changes

```bash
cd ../backend && uv run python -m app.cli openapi > ../frontend/openapi.json
cd ../frontend && npm run generate && npm run typecheck
```

The type check then shows every place that needs an update. Form checks come from the same file, so they follow the backend's rules.

## How it gets its data

- Shop pages are made on the server and keep what they read for 60 seconds. Saving in the admin screens refreshes them at once.
- The browser sends its requests to `/api/v1/...` on the website's own address, and the website passes them on to the backend.

## Add a kind of homepage section

1. In the backend, add it to `SectionType` in `app/models/enums.py` and to `app/schemas/homepage.py`, and add the new enum value in a migration.
2. Update the API as shown above.
3. Add its admin form in `src/admin/sections.ts` and its look in `src/components/Sections.tsx`.
