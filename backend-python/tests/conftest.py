"""
Shared pytest fixtures.

Environment defaults are set before anything imports ``app``: Settings in
app/core/config.py refuses to load without DATABASE_URL, SECRET_KEY and
CLAUDE_API_KEY. The values are dummies; no test talks to a real service.
"""

import os

os.environ.setdefault("SECRET_KEY", "test-secret-key-" + "x" * 32)
os.environ.setdefault("CLAUDE_API_KEY", "test")
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://u:p@localhost/test")

import pytest  # noqa: E402
import pytest_asyncio  # noqa: E402


@pytest.fixture
def no_rate_limit():
    """Disable the shared slowapi limiter for the test, then restore it."""
    from app.core.limiter import limiter

    previous = limiter.enabled
    limiter.enabled = False
    try:
        yield limiter
    finally:
        limiter.enabled = previous


# --- PostgreSQL ---------------------------------------------------------------
# Opt-in: set TEST_DATABASE_URL (postgresql+asyncpg://...) to a throwaway
# database. Tests using `pg` are skipped when it is unset. Every table is
# truncated after each test.


def _test_database_url() -> str:
    return os.environ.get("TEST_DATABASE_URL", "").strip()


@pytest_asyncio.fixture(scope="session")
async def pg_engine():
    url = _test_database_url()
    if not url:
        pytest.skip("TEST_DATABASE_URL is not set; skipping database tests")
    if url == os.environ.get("DATABASE_URL"):
        pytest.fail("TEST_DATABASE_URL must not equal DATABASE_URL (tests TRUNCATE)")

    from sqlalchemy.ext.asyncio import create_async_engine

    import app.models  # noqa: F401  registers every model on Base.metadata
    from app.core.database import Base

    engine = create_async_engine(url, future=True)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    try:
        yield engine
    finally:
        await engine.dispose()


@pytest_asyncio.fixture
async def pg(pg_engine):
    """AsyncSession on the test database; all tables are truncated afterwards."""
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

    from app.core.database import Base

    factory = async_sessionmaker(pg_engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        try:
            yield session
        finally:
            await session.rollback()

    tables = ", ".join(f'"{t.name}"' for t in Base.metadata.sorted_tables)
    if tables:
        async with pg_engine.begin() as conn:
            await conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
