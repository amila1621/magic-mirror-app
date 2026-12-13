"""
Migrations 015_b2b_core through 025_b2b_product_fit (B2B Implementation
Plan, sections 3, 7.2, 11.2 and 12; gate G1-1; Wardrobe Insights phase 1;
size advice S1-01, S1-02 and S1-04).

The offline SQL from ``alembic upgrade 014_add_fashn_aimodel:025_b2b_product_fit --sql``
must render without a database, and on Postgres it must apply twice without
error both on an empty database and on one where ``create_all`` already made
the tables. The brand_* schema it produces must match what ``create_all``
produces from the models.

Rendering runs in a subprocess with a dummy DATABASE_URL (offline mode never
connects). Applying needs TEST_DATABASE_URL and the right to CREATE DATABASE
on that server: each apply runs in its own scratch database, dropped afterwards,
so the shared ``pg`` database is never touched.
"""

import os
import subprocess
import sys
import uuid
from pathlib import Path

import pytest
import pytest_asyncio

BACKEND = Path(__file__).resolve().parents[2]
BRAND_TABLES = (
    "brands",
    "brand_api_keys",
    "brand_products",
    "brand_sessions",
    "brand_events",
    "brand_usage",
    "brand_catalog_syncs",
    # 020_b2b_portal_users
    "brand_users",
    "brand_user_tokens",
    # 021_b2b_platform_admins
    "platform_admins",
    "platform_admin_tokens",
    # 022_b2b_wardrobe_insights
    "brand_wardrobe_counts",
    # 023_b2b_product_sizes
    "brand_product_sizes",
    # 024_b2b_size_charts
    "brand_size_charts",
    "brand_size_chart_rows",
    # 025_b2b_product_fit
    "brand_product_fit",
)


@pytest.fixture(scope="module")
def offline_sql() -> str:
    env = {
        **os.environ,
        # Never let alembic's env.py pick up backend-python/.env's DATABASE_URL.
        "DATABASE_URL": "postgresql+asyncpg://offline:offline@127.0.0.1:1/offline",
        "SECRET_KEY": "offline-render-" + "x" * 32,
        "CLAUDE_API_KEY": "offline",
    }
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "alembic",
            "upgrade",
            "014_add_fashn_aimodel:025_b2b_product_fit",
            "--sql",
        ],
        cwd=BACKEND,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert result.returncode == 0, result.stderr[-2000:]
    return result.stdout


# --- Rendering (no database) ----------------------------------------------------


def test_offline_sql_renders_every_table_idempotently(offline_sql):
    lowered = offline_sql.lower()

    for table in BRAND_TABLES:
        assert f"create table if not exists {table} (" in lowered, table
    assert "create type" not in lowered  # enum-like columns are VARCHAR
    assert "drop " not in lowered
    assert "alter table users" not in lowered  # no existing table changes
    assert (
        "update alembic_version set version_num='015_b2b_core' "
        "where alembic_version.version_num = '014_add_fashn_aimodel'"
    ) in lowered
    assert (
        "update alembic_version set version_num='016_b2b_product_tags' "
        "where alembic_version.version_num = '015_b2b_core'"
    ) in lowered
    for column in ("audience", "collection", "fit", "occasions"):
        assert (
            f"alter table brand_products add column if not exists {column} " in lowered
        )
    assert (
        "create index if not exists ix_be_tryon_started_created "
        "on brand_events (created_at) where type = 'tryon_started'"
    ) in lowered
    assert (
        "update alembic_version set version_num='017_b2b_tryon_index' "
        "where alembic_version.version_num = '016_b2b_product_tags'"
    ) in lowered
    assert (
        "alter table brand_products add column if not exists tryon_bulky boolean"
    ) in lowered
    assert (
        "alter table brand_sessions add column if not exists insights_recorded boolean"
    ) in lowered
    assert (
        "update alembic_version set version_num='022_b2b_wardrobe_insights' "
        "where alembic_version.version_num = '021_b2b_platform_admins'"
    ) in lowered
    assert (
        "update alembic_version set version_num='023_b2b_product_sizes' "
        "where alembic_version.version_num = '022_b2b_wardrobe_insights'"
    ) in lowered
    assert (
        "update alembic_version set version_num='024_b2b_size_charts' "
        "where alembic_version.version_num = '023_b2b_product_sizes'"
    ) in lowered
    assert "alter table brand_products add column if not exists size_chart_id integer" in lowered
    assert (
        "update alembic_version set version_num='025_b2b_product_fit' "
        "where alembic_version.version_num = '024_b2b_size_charts'"
    ) in lowered
    assert (
        "update alembic_version set version_num='018_b2b_tryon_bulky' "
        "where alembic_version.version_num = '017_b2b_tryon_index'"
    ) in lowered
    for statement in _statements(lowered):
        if statement.startswith("create index"):
            assert statement.startswith("create index if not exists"), statement
        if statement.startswith("create unique index"):
            assert "if not exists" in statement, statement
        if statement.startswith("alter table") and "add constraint" in statement:
            pytest.fail(f"unguarded ADD CONSTRAINT: {statement[:120]}")


@pytest.mark.parametrize(
    "revision",
    [
        "015_b2b_core",
        "016_b2b_product_tags",
        "017_b2b_tryon_index",
        "018_b2b_tryon_bulky",
        "019_product_gallery",
        "020_b2b_portal_users",
        "021_b2b_platform_admins",
        "022_b2b_wardrobe_insights",
        "023_b2b_product_sizes",
        "024_b2b_size_charts",
        "025_b2b_product_fit",
    ],
)
def test_revision_id_fits_the_default_alembic_version_width(revision):
    source = (BACKEND / f"migrations/versions/{revision}.py").read_text()

    assert f"revision = '{revision}'" in source
    assert len(revision) <= 32  # production alembic_version is VARCHAR(32)


def _statements(sql: str):
    """Top-level statements; DO $$ ... $$ blocks are kept whole."""
    out, buf, in_dollar = [], [], False
    for line in sql.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("--"):
            continue
        buf.append(stripped)
        in_dollar ^= stripped.count("$$") % 2 == 1
        if not in_dollar and stripped.endswith(";"):
            out.append(" ".join(buf))
            buf = []
    return out


# --- Applying (Postgres) --------------------------------------------------------


def _server_url() -> str:
    url = os.environ.get("TEST_DATABASE_URL", "").strip()
    if not url:
        pytest.skip("TEST_DATABASE_URL is not set; skipping database tests")
    return url


@pytest_asyncio.fixture
async def scratch_db():
    """``url = await scratch_db()`` -> a new empty database on the
    TEST_DATABASE_URL server, dropped at teardown."""
    import asyncpg
    from sqlalchemy.engine import make_url

    base = make_url(_server_url())
    dsn = base.set(drivername="postgresql").render_as_string(hide_password=False)
    created = []

    async def factory() -> str:
        name = f"b2b_mig_{uuid.uuid4().hex[:12]}"
        conn = await asyncpg.connect(dsn)
        try:
            await conn.execute(f'CREATE DATABASE "{name}"')
        except asyncpg.InsufficientPrivilegeError:
            pytest.skip("the TEST_DATABASE_URL role cannot CREATE DATABASE")
        finally:
            await conn.close()
        created.append(name)
        return base.set(database=name).render_as_string(hide_password=False)

    yield factory

    conn = await asyncpg.connect(dsn)
    try:
        for name in created:
            await conn.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
    finally:
        await conn.close()


def _asyncpg_dsn(url: str) -> str:
    from sqlalchemy.engine import make_url

    return (
        make_url(url).set(drivername="postgresql").render_as_string(hide_password=False)
    )


async def _apply_twice(url: str, sql: str) -> None:
    import asyncpg

    conn = await asyncpg.connect(_asyncpg_dsn(url))
    try:
        await conn.execute(
            "CREATE TABLE IF NOT EXISTS alembic_version "
            "(version_num VARCHAR(255) NOT NULL PRIMARY KEY)"
        )
        await conn.execute(
            "INSERT INTO alembic_version VALUES ('014_add_fashn_aimodel') "
            "ON CONFLICT DO NOTHING"
        )
        await conn.execute(sql)
        assert await conn.fetchval("SELECT version_num FROM alembic_version") == (
            "025_b2b_product_fit"
        )
        await conn.execute(sql)  # the second apply must be a no-op, not an error
        assert await conn.fetchval("SELECT version_num FROM alembic_version") == (
            "025_b2b_product_fit"
        )
    finally:
        await conn.close()


async def _create_all(url: str) -> None:
    import app.models  # noqa: F401  registers every model on Base.metadata
    from app.core.database import Base
    from sqlalchemy.ext.asyncio import create_async_engine

    engine = create_async_engine(url)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    finally:
        await engine.dispose()


_SCHEMA_QUERIES = {
    "columns": """
        SELECT table_name, column_name, data_type, udt_name, is_nullable,
               coalesce(character_maximum_length, -1), coalesce(column_default, '')
          FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = ANY($1::text[])
    """,
    "indexes": """
        SELECT tablename, indexname, indexdef
          FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = ANY($1::text[])
    """,
    "constraints": """
        SELECT rel.relname, con.conname, con.contype,
               pg_get_constraintdef(con.oid)
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
         WHERE rel.relname = ANY($1::text[])
    """,
}


async def _brand_schema(url: str):
    import asyncpg

    conn = await asyncpg.connect(_asyncpg_dsn(url))
    try:
        return {
            name: sorted(tuple(r) for r in await conn.fetch(query, list(BRAND_TABLES)))
            for name, query in _SCHEMA_QUERIES.items()
        }
    finally:
        await conn.close()


@pytest.mark.asyncio
async def test_offline_sql_applies_twice_on_an_empty_database(offline_sql, scratch_db):
    url = await scratch_db()

    await _apply_twice(url, offline_sql)

    schema = await _brand_schema(url)
    assert {row[0] for row in schema["columns"]} == set(BRAND_TABLES)


@pytest.mark.asyncio
async def test_offline_sql_applies_twice_on_a_create_all_database(
    offline_sql, scratch_db
):
    url = await scratch_db()
    await _create_all(url)

    await _apply_twice(url, offline_sql)

    schema = await _brand_schema(url)
    assert {row[0] for row in schema["columns"]} == set(BRAND_TABLES)


@pytest.mark.asyncio
async def test_migration_and_create_all_build_the_same_brand_schema(
    offline_sql, scratch_db
):
    """P1-01 acceptance: create_all and the migration agree on columns,
    defaults, indexes and constraints of every brand table."""
    migrated = await scratch_db()
    modelled = await scratch_db()
    await _apply_twice(migrated, offline_sql)
    await _create_all(modelled)

    from_migration = await _brand_schema(migrated)
    from_models = await _brand_schema(modelled)

    assert any(
        row[1] == "ix_be_tryon_started_created"
        and "WHERE" in row[2]
        and "tryon_started" in row[2]
        for row in from_migration["indexes"]
    )
    for part in ("columns", "indexes", "constraints"):
        only_migration = set(from_migration[part]) - set(from_models[part])
        only_models = set(from_models[part]) - set(from_migration[part])
        assert not only_migration and not only_models, (
            part,
            sorted(only_migration),
            sorted(only_models),
        )
