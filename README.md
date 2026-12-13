# Magic Mirror — AI stylist app and B2B "Complete my look" platform

Magic Mirror is an AI fashion stylist. A person photographs their outfit or wardrobe, and the app recognises each garment, scores the look and suggests what to pair it with. The same engine also runs as a **B2B platform**: fashion shops embed a widget that recognises what a shopper is wearing and picks matching products from the shop's own catalog.

I designed and built the whole system myself: the FastAPI backend, the Claude integration, the mobile app, the brand portal, the embeddable widget, CI and deployment.

> **Live:** [magicmirror.live](https://magicmirror.live) · Android app: https://play.google.com/store/apps/details?id=com.fashioninsight.app&hl=en

---

## What this repo shows

| Area | Where to look |
|---|---|
| **LLM features in production** | Claude tool use for structured output (`app/services/b2b_ai_client.py`, `app/prompts/b2b/`) |
| **Reliability around the model** | Timeouts, retries, named failure codes, validated outputs, deterministic fallbacks when ranking fails |
| **Cost control** | Prompt caching on the static system prompt; token and cache usage logged for every call; a fast model for cheap tasks |
| **Testing** | **1,840 backend tests** passing (plus 605 Postgres integration tests run in CI), with a fake Anthropic client so no test calls the real API |
| **Evaluation** | A golden-set eval for "Complete my look" that records latency and produces a human pass/fail review sheet (`scripts/b2b/eval_look.py`) |
| **Security** | SSRF-safe URL fetching, per-brand API keys, TOTP 2FA and audit logs for admins, rate limiting, strict CORS, blocking dependency audit |
| **Delivery** | GitHub Actions CI, Docker Compose, Alembic migrations, scripted releases with smoke tests and automatic rollback |

---

## Architecture

```mermaid
flowchart LR
    subgraph Clients
        A[Mobile app<br/>React Native / Expo]
        W[Shop widget<br/>React + Vite, iframe]
        P[Brand portal<br/>React + Vite]
    end

    subgraph Backend [FastAPI backend]
        API[api<br/>auth · analysis · wardrobe · B2B]
        ADM[admin_api<br/>platform admin, 2FA, audit]
        CEL[Celery workers<br/>images · AI jobs · email · push]
    end

    A --> API
    W --> API
    P --> API
    API --> PG[(PostgreSQL)]
    API --> R[(Redis<br/>cache · queue · rate limits)]
    CEL --> R
    CEL --> PG
    API --> C[Claude API<br/>Sonnet + Haiku]
    API --> F[Virtual try-on<br/>FASHN]
    API --> S[Stripe]
    ADM --> PG
```

### "Complete my look" request flow (B2B)

1. **Session:** the widget opens a short-lived session with the shop's widget key. The key is checked against the page's origin.
2. **Recognise:** the shopper's photo goes to Claude. It returns the garments it sees as structured tool output in a fixed fashion vocabulary (`app/b2b/vocabulary.py`).
3. **Filter (optional):** free text such as "for a summer wedding" is turned into structured filters by a fast model. If this call fails, matching carries on without the filters.
4. **Candidates:** compatible products are pulled from the shop's synced catalog using rules, not the model.
5. **Rank:** Claude picks 3–5 products and writes a short look note. Each pick is checked against the candidate list. If the call fails or returns fewer than 3 valid picks, the API falls back to deterministic ranking tiers, so the shopper always gets an answer.
6. **Close:** the widget ends the session, and a retention job deletes expired sessions and old events.

---

## AI design decisions

- **Structured output through tool use, not free-text parsing.** Every model call has a tool schema, and the response is validated before use.
- **The model never has the last word on data.** Picks must exist in the candidate list; unknown IDs are dropped.
- **Graceful degradation.** Optional steps fail open; ranking falls back to rules; failures carry stable error codes.
- **Prompt caching.** The system prompt is split into a static rules block and a per-brand tone block, both cached.
- **Privacy in logs.** Prompts, shopper text, catalog text and keys are never logged. Logs carry only the operation, an error code and token counts.
- **Two model tiers.** Sonnet for recognition and ranking, Haiku for filters, tagging and quick scores.

---

## Testing and evaluation

```bash
cd backend-python
python -m pytest -q            # 1,840 tests, about 45 s; no network, no API key needed
```

- `tests/fakes/anthropic_fake.py` mimics the Anthropic client, including tool-use blocks, usage data and API errors such as 429 and 529. This lets tests cover the failure paths, not just the happy path.
- Integration tests run against a real PostgreSQL 15 database in CI.
- The widget has Playwright browser tests against a mock API; the portal has Vitest tests.
- `scripts/b2b/eval_look.py` runs a golden set of photos against a local API and writes `review.html` / `review.csv` for human review, plus per-call latency in `calls.csv`.

CI (`.github/workflows/ci.yml`) runs on every PR and push to `main`: backend tests, portal tests and build, widget build with a bundle-size budget and Playwright tests, and a dependency audit (`pip-audit`, `npm audit`) that fails the build on known vulnerabilities.

---

## Tech stack

| Layer | Stack |
|---|---|
| Backend | Python 3.11, FastAPI, Pydantic v2, SQLAlchemy 2 (async), Alembic, Celery, Redis |
| Database | PostgreSQL 15 |
| AI | Anthropic Claude (Sonnet, Haiku) with tool use and prompt caching; FASHN virtual try-on |
| Mobile | React Native 0.79, Expo 53, Zustand, React Navigation |
| Web | React + Vite (brand portal, embeddable widget) |
| Payments and auth | Stripe, JWT, Google and Apple sign-in, TOTP 2FA |
| Infra | Docker Compose, nginx, GitHub Actions |

---

## Repository layout

```
backend-python/
  app/
    api/routes/      HTTP routes (auth, analyze, wardrobe, outfits, b2b_*)
    services/        business logic and AI clients
    prompts/b2b/     prompt and tool definitions
    b2b/             fashion vocabulary and look types
    core/            config, security, rate limiting, safe fetch, audit logs
    models/          SQLAlchemy models
    tasks/           Celery tasks
  admin_api/         separate platform-admin API
  tests/             pytest suite and fakes
  scripts/b2b/       demo seeding and the golden-set eval
frontend/            React Native mobile app
portal/              brand portal (React + Vite)
widget/              embeddable shop widget (React + Vite + Playwright)
website/             marketing site
deploy/              release script, runbooks, cron jobs
```

---

## Running locally

```bash
cd backend-python
cp .env.example .env               # fill in the values; a Claude API key is needed only for live AI calls
docker compose up -d postgres redis
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

API docs: `http://localhost:8000/docs`

Mobile app:

```bash
cd frontend && npm install && npx expo start
```

---

## Roadmap

- [ ] Automated eval in CI: score the golden set with deterministic checks plus an LLM judge, and fail the build on regressions
- [ ] Tracing for every model call (latency, cost, failures) with Langfuse or OpenTelemetry
- [ ] Vector search over wardrobe items with pgvector ("find items like this")

---

**Author:** Amila Wijesekara · [LinkedIn](https://www.linkedin.com/in/amila-wijesekara) · AI engineer building production LLM systems