# Magic Mirror backend

FastAPI backend for the Magic Mirror mobile app and the B2B platform (shop widget and brand portal). See the [root README](../README.md) for the architecture and the AI design.

There are two apps in this folder:

| App | Entry point | Port | What |
|---|---|---|---|
| API | `app.main:app` | 8000 | Mobile app API (auth, analysis, wardrobe, outfits, chat, subscriptions) and the B2B APIs (`b2b_widget`, `b2b_portal`, `b2b_server`, `b2b_platform`) |
| Admin API | `admin_api.main:app` | 8001 | Platform admin: TOTP 2FA, audit log. Bound to loopback only. |

Background jobs (image processing, AI jobs, email, push) run as Celery workers on Redis (`app/tasks/`).

## Layout

```
app/
  api/routes/     HTTP routes
  services/       business logic and AI clients
  prompts/b2b/    prompt and tool definitions
  b2b/            fashion vocabulary and look types
  core/           config, security, rate limiting, safe fetch, audit logs
  models/         SQLAlchemy models
  tasks/          Celery tasks
admin_api/        platform-admin API
migrations/       Alembic migrations
seed_data/b2b/    demo brand catalog
scripts/b2b/      demo seeding, demo feed builder, golden-set eval
tests/            pytest suite; tests/fakes/ holds the fake Anthropic client
```

## Run locally

```bash
cp .env.example .env                 # fill in the values; a Claude API key is needed only for live AI calls
docker compose up -d postgres redis
python -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m uvicorn app.main:app --reload --port 8000
```

API docs: `http://localhost:8000/docs`

## Tests

```bash
.venv/bin/python -m pytest -q
```

No test calls the real Claude API or the network. Database tests run only when `TEST_DATABASE_URL` points at a throwaway PostgreSQL database (`postgresql+asyncpg://...`); without it they are skipped. CI runs both.

## Demo data

- `scripts/b2b/seed_demo_brand.py` seeds the demo brand from `seed_data/b2b/demo_brand_products.json`.
- `scripts/b2b/build_demo_feed.py` writes the demo shop's product feed (`widget/dev/demo-shop/feed.xml`).
- `scripts/b2b/eval_look.py` runs the golden-set eval for "Complete my look" against a local API.

## Deployment

Releases go through `deploy/release.sh` at the repo root (backup, rebuild, smoke test, automatic rollback). See `deploy/runbooks/b2b-deploy.md`.
