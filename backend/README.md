# ABYSS FastAPI backend

FastAPI owns the database, sessions, credits, subscriptions, partners, bot, webhooks and the Chat Completions-compatible API. Next.js (`frontend/`) is the only UI and proxies `/api/*` and `/v1/*` here.

## Run

```bash
pip install -r backend/requirements.txt
python backend/run.py
```

API on `http://127.0.0.1:8787`. The UI runs separately on `3000` (`npm run dev`).

Provider base URL, key, Flash/Pro models, optional fallback and HTTP proxy are settings in `/admin/settings`.

`DATABASE_URL` points to PostgreSQL.

## Tests

```bash
pip install -r backend/requirements-dev.txt
python -m playwright install chromium
python -m pytest backend -q
```

- `backend/tests/test_*.py` — API integration tests against an isolated database.
- `backend/tests/e2e/test_ui.py` — end-to-end UI (starts uvicorn and Next).

## Structure

```
app/main.py       app, CORS, security headers
app/errors.py     error envelope
app/schemas.py    Pydantic models
app/streaming.py  SSE over the blocking provider
app/modern/       DB, auth, billing, referral, provider, routers
scripts/          serve, test runner, stop, seed, smoke
```

Both processes must use the same PostgreSQL `DATABASE_URL`: admin pages write directly to the DB.
