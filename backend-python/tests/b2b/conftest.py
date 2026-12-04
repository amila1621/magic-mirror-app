"""
B2B test fixtures (B2B Implementation Plan, section 8 "Phase 1").

Environment defaults are set before anything imports ``app`` or ``admin_api``:
B2B on, two different 32+ char secrets, DEBUG off (so TrustedHost and the
cache-stats middleware behave as in production), an admin key, and the admin
audit log in a temp directory. The ``b2b_settings`` fixture also patches the
cached Settings object, in case another test module loaded it first.

Database tests use the shared ``pg`` fixture (tests/conftest.py), which skips
when TEST_DATABASE_URL is unset. HTTP clients run the real ASGI apps with
``get_db`` overridden to sessions on the test engine; tests that never reach
the database (503 checks, token rejection) use ``api_nodb``.
"""

import os
import re
import tempfile
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence

TEST_SESSION_SECRET = "test-b2b-session-secret-" + "s" * 32
TEST_RECOGNITION_SECRET = "test-b2b-recognition-secret-" + "r" * 32
TEST_PORTAL_SECRET = "test-b2b-portal-secret-" + "p" * 32
TEST_PLATFORM_SECRET = "test-b2b-platform-secret-" + "q" * 32
TEST_PLATFORM_TOTP_KEY = "dGVzdC1wbGF0Zm9ybS10b3RwLWtleS0zMmJ5dGVzISE="  # Fernet test key
TEST_ADMIN_KEY = "test-admin-key-" + "a" * 40

os.environ.setdefault("DEBUG", "false")
os.environ.setdefault("B2B_ENABLED", "true")
os.environ.setdefault("B2B_SESSION_SECRET", TEST_SESSION_SECRET)
os.environ.setdefault("B2B_RECOGNITION_SECRET", TEST_RECOGNITION_SECRET)
os.environ.setdefault("B2B_PORTAL_SECRET", TEST_PORTAL_SECRET)
os.environ.setdefault("B2B_PLATFORM_SECRET", TEST_PLATFORM_SECRET)
os.environ.setdefault("B2B_PLATFORM_TOTP_KEY", TEST_PLATFORM_TOTP_KEY)
os.environ.setdefault("ADMIN_SECRET_KEY", TEST_ADMIN_KEY)
# Forced, not defaulted: tests must never append to a real audit log.
os.environ["ADMIN_AUDIT_LOG"] = str(
    Path(tempfile.mkdtemp(prefix="b2b-audit-")) / "admin_audit.log"
)

import logging  # noqa: E402

import httpx  # noqa: E402
import pytest  # noqa: E402
import pytest_asyncio  # noqa: E402
from sqlalchemy import event, select, text  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker  # noqa: E402

# The test client logs every request URL at INFO, including ?key=mm_pub_...;
# that is test tooling, not the app, so keep it out of caplog.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)

B2B = "/api/v1/b2b"
ORIGIN = "https://shop.example"
BRAND_SCOPED_TABLES = (
    "brand_api_keys",
    "brand_products",
    "brand_sessions",
    "brand_events",
    "brand_usage",
    "brand_catalog_syncs",
)


# --- Settings, limiter --------------------------------------------------------


@pytest.fixture(autouse=True)
def b2b_settings(monkeypatch):
    """B2B enabled with valid, distinct secrets on the cached Settings object."""
    from app.core.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "B2B_ENABLED", True)
    monkeypatch.setattr(settings, "B2B_SESSION_SECRET", TEST_SESSION_SECRET)
    monkeypatch.setattr(settings, "B2B_RECOGNITION_SECRET", TEST_RECOGNITION_SECRET)
    monkeypatch.setattr(settings, "B2B_PORTAL_SECRET", TEST_PORTAL_SECRET)
    monkeypatch.setattr(settings, "B2B_PLATFORM_SECRET", TEST_PLATFORM_SECRET)
    monkeypatch.setattr(settings, "B2B_PLATFORM_TOTP_KEY", TEST_PLATFORM_TOTP_KEY)
    return settings


@pytest.fixture(autouse=True)
def _limits_off(no_rate_limit):
    """Rate limits are not under test here; the suites make many calls."""
    return no_rate_limit


# --- Database -----------------------------------------------------------------


@pytest.fixture
def session_factory(pg_engine):
    return async_sessionmaker(pg_engine, class_=AsyncSession, expire_on_commit=False)


@pytest_asyncio.fixture
async def fresh(session_factory):
    """A second session for reading back what a route committed (the ``pg``
    session's identity map would serve stale rows)."""
    async with session_factory() as session:
        yield session


def _db_override(factory):
    async def get_test_db():
        async with factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    return get_test_db


# --- HTTP clients -------------------------------------------------------------


def _client(asgi_app, **kwargs) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=asgi_app),
        base_url="http://localhost",
        **kwargs,
    )


@pytest_asyncio.fixture
async def api(session_factory):
    """Client on app.main:app with get_db bound to the test database."""
    from app.core.database import get_db
    from app.main import app

    from app.core.database import get_session_factory

    app.dependency_overrides[get_db] = _db_override(session_factory)
    app.dependency_overrides[get_session_factory] = lambda: session_factory
    try:
        async with _client(app) as client:
            yield client
    finally:
        app.dependency_overrides.pop(get_db, None)
        app.dependency_overrides.pop(get_session_factory, None)


@pytest_asyncio.fixture
async def api_nodb():
    """Client on app.main:app with the real get_db. Its session never connects
    unless a query runs, so this is for paths that fail before any query."""
    from app.main import app

    async with _client(app) as client:
        yield client


@pytest_asyncio.fixture
async def admin(session_factory):
    """Client on admin_api.main:app with X-Admin-Key set and the test database."""
    from admin_api.auth import ADMIN_SECRET_KEY
    from admin_api.main import app as admin_app
    from app.core.database import get_db

    from app.core.database import get_session_factory

    admin_app.dependency_overrides[get_db] = _db_override(session_factory)
    admin_app.dependency_overrides[get_session_factory] = lambda: session_factory
    try:
        async with _client(admin_app, headers={"X-Admin-Key": ADMIN_SECRET_KEY}) as c:
            yield c
    finally:
        admin_app.dependency_overrides.pop(get_db, None)
        admin_app.dependency_overrides.pop(get_session_factory, None)


# --- Factories ----------------------------------------------------------------


@pytest.fixture
def make_brand(pg):
    """``await make_brand("acme", allowed_origins=[...], status="paused", ...)``"""
    from app.models.brand import Brand

    async def factory(slug: str = "acme", **fields: Any) -> Brand:
        values: Dict[str, Any] = {
            "name": f"{slug.title()} Brand",
            "allowed_origins": [ORIGIN],
            "languages": ["en"],
            "default_language": "en",
        }
        values.update(fields)
        brand = Brand(slug=slug, **values)
        pg.add(brand)
        await pg.commit()
        await pg.refresh(brand)
        return brand

    return factory


@pytest.fixture
def make_key(pg):
    """``key = await make_key(brand, "server")`` -> GeneratedKey (key.key is the
    full secret). ``revoked=True`` inserts it already revoked."""
    from app.core.b2b_tokens import generate_brand_key
    from app.models.brand_api_key import BrandApiKey

    async def factory(brand, kind: str = "server", *, revoked: bool = False):
        generated = generate_brand_key(kind)
        pg.add(
            BrandApiKey(
                brand_id=brand.id,
                kind=kind,
                key_prefix=generated.key_prefix,
                key_hash=generated.key_hash,
                label="test",
                revoked_at=datetime.now(timezone.utc) if revoked else None,
            )
        )
        await pg.commit()
        return generated

    return factory


@pytest.fixture
def make_session(pg):
    """``created = await make_session(brand)`` -> CreatedSession;
    ``created.response.session_token`` is the bearer token."""
    from app.schemas.b2b import SessionCreateRequest
    from app.services import b2b_session_service

    async def factory(brand, host_origin: str = ORIGIN, **fields: Any):
        request = SessionCreateRequest(host_origin=host_origin, **fields)
        return await b2b_session_service.create_session(pg, brand, request)

    return factory


@pytest.fixture
def make_product(pg):
    from app.models.brand_product import BrandProduct

    async def factory(brand, sku: str, **fields: Any) -> BrandProduct:
        values: Dict[str, Any] = {
            "name": f"Product {sku}",
            "url": f"https://shop.example/p/{sku}",
            "image_url": f"https://shop.example/i/{sku}.jpg",
            "tag_status": "pending",
        }
        values.update(fields)
        product = BrandProduct(brand_id=brand.id, sku=sku, **values)
        pg.add(product)
        await pg.commit()
        await pg.refresh(product)
        return product

    return factory


def bearer(token: str) -> Dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def brand_key(key: str) -> Dict[str, str]:
    return {"X-Brand-Key": key}


def error_code(response: httpx.Response) -> Optional[str]:
    try:
        return response.json()["error"]["code"]
    except Exception:
        return None


async def rows(session: AsyncSession, model, **where: Any) -> List[Any]:
    query = select(model).execution_options(populate_existing=True)
    for name, value in where.items():
        query = query.where(getattr(model, name) == value)
    return list((await session.execute(query)).scalars())


async def count_rows(session: AsyncSession, table: str, brand_id: int) -> int:
    result = await session.execute(
        text(f"SELECT count(*) FROM {table} WHERE brand_id = :b"), {"b": brand_id}
    )
    return int(result.scalar_one())


# --- SQL capture --------------------------------------------------------------


class SqlCapture:
    """Statements (and their parameters) sent to Postgres while active."""

    def __init__(self) -> None:
        self.statements: List[tuple] = []

    def brand_scoped(self) -> List[tuple]:
        return [
            (stmt, params)
            for stmt, params in self.statements
            if any(re.search(rf"\b{t}\b", stmt, re.I) for t in BRAND_SCOPED_TABLES)
        ]


@pytest.fixture
def capture_sql(pg_engine):
    """``with capture_sql() as cap: ...``; then inspect ``cap.statements``."""

    @contextmanager
    def capture():
        cap = SqlCapture()

        def listener(conn, cursor, statement, parameters, context, executemany):
            cap.statements.append((statement, parameters))

        event.listen(pg_engine.sync_engine, "before_cursor_execute", listener)
        try:
            yield cap
        finally:
            event.remove(pg_engine.sync_engine, "before_cursor_execute", listener)

    return capture


# Statements on a brand-scoped table that legitimately do not filter by
# brand_id:
# - authentication looks the key up by its public prefix to find out which
#   brand it belongs to;
# - the ORM's flush / refresh of a row it already loaded, addressed by primary
#   key alone (``UPDATE brand_products SET ... WHERE brand_products.id = $4``).
#   That row came from a brand-scoped SELECT, and no Phase 1 route accepts a
#   numeric row id from the client (they take slugs, SKUs, prefixes, tokens).
_ALLOWED_UNSCOPED = (
    re.compile(
        r"from brand_api_keys\s+where brand_api_keys\.key_prefix = \S+\s*$", re.I
    ),
    re.compile(r"\bwhere (brand_\w+)\.id = \$\d+(::integer)?\s*$", re.I),
)


def unscoped_statements(statements: Iterable[tuple]) -> List[str]:
    """Statements on brand_* tables that do not constrain brand_id: an INSERT
    without a brand_id column, or any other statement without brand_id in its
    WHERE clause. See _ALLOWED_UNSCOPED for the two allowed exceptions."""
    bad = []
    for stmt, _params in statements:
        flat = " ".join(stmt.split())
        lowered = flat.lower()
        if not any(re.search(rf"\b{t}\b", lowered) for t in BRAND_SCOPED_TABLES):
            continue
        if lowered.startswith("insert"):
            columns = lowered.split("(", 1)[1].split(")", 1)[0]
            ok = re.search(r"\bbrand_id\b", columns) is not None
        else:
            where = lowered.split(" where ", 1)[1] if " where " in lowered else ""
            ok = re.search(r"\bbrand_id\b", where) is not None
        if not ok and not any(p.search(lowered) for p in _ALLOWED_UNSCOPED):
            bad.append(flat)
    return bad


# --- Admin audit log ----------------------------------------------------------


class AuditLog:
    """Lines appended to the admin audit log since the fixture started."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.offset = path.stat().st_size if path.exists() else 0

    def lines(self) -> List[str]:
        for handler in logging.getLogger("admin_audit").handlers:
            handler.flush()
        if not self.path.exists():
            return []
        with self.path.open("r", encoding="utf-8") as fh:
            fh.seek(self.offset)
            return [line for line in fh.read().splitlines() if line.strip()]

    def records(self) -> List[Dict[str, Any]]:
        import json

        return [json.loads(line) for line in self.lines()]

    def actions(self) -> Sequence[str]:
        return [r["action"] for r in self.records()]


@pytest.fixture
def audit_log():
    from admin_api.audit import LOG_PATH

    return AuditLog(Path(LOG_PATH))
