"""B2B core tables: brands, keys, products, sessions, events, usage, catalog syncs

Revision ID: 015_b2b_core
Revises: 014_add_fashn_aimodel
Create Date: 2026-10-28

B2B Phase 1 (P1-02). Schema from docs/B2B Implementation Plan.md section 3.
The models in app/models/brand*.py declare the same columns, defaults,
constraint names and index names, so a database built by create_all and one
built by this revision have identical brand_* tables.

Every statement is idempotent so the revision can be applied on top of a
database where create_all already made some or all of the tables (for
example, code deployed before the SQL was applied), and so applying the
offline SQL twice is a no-op:
  - tables:  CREATE TABLE IF NOT EXISTS (id SERIAL + inline PRIMARY KEY only)
  - indexes: CREATE INDEX IF NOT EXISTS
  - unique / check / foreign-key constraints: added in DO blocks guarded by a
    pg_constraint lookup on (conname, conrelid)

Column order puts id, created_at, updated_at last, matching what create_all
emits for the Base mixin columns. The ix_<table>_id indexes mirror
Base.id's index=True (redundant with the primary key, but create_all makes
them, so the migration does too).

Enum-like columns are VARCHAR checked in code; no PG enum types are created.
No existing table is changed.
"""
from alembic import op

revision = '015_b2b_core'
down_revision = '014_add_fashn_aimodel'
branch_labels = None
depends_on = None


_BASE_COLUMNS = """
    id SERIAL NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL"""


def _table(name, columns):
    return (
        f"CREATE TABLE IF NOT EXISTS {name} ({columns.rstrip()},{_BASE_COLUMNS},\n"
        f"    CONSTRAINT {name}_pkey PRIMARY KEY (id)\n)"
    )


# Parents before children; brand_catalog_syncs before brand_products and
# brand_sessions before brand_events. Foreign keys are added after all
# tables exist, so the order only matters for readability.
TABLES = [
    _table("brands", """
    slug VARCHAR(64) NOT NULL,
    name VARCHAR(200) NOT NULL,
    status VARCHAR(16) DEFAULT 'active' NOT NULL,
    plan VARCHAR(32) DEFAULT 'pilot' NOT NULL,
    tone_prompt TEXT,
    branding JSONB DEFAULT '{}'::jsonb NOT NULL,
    enabled_features JSONB DEFAULT '{"complete_look": true, "style_owned": false, "tryon": false}'::jsonb NOT NULL,
    allowed_origins TEXT[] DEFAULT '{}'::text[] NOT NULL,
    image_hosts TEXT[] DEFAULT '{}'::text[] NOT NULL,
    default_language VARCHAR(8) DEFAULT 'en' NOT NULL,
    languages TEXT[] DEFAULT '{en}'::text[] NOT NULL,
    allowances JSONB DEFAULT '{"styling": {"limit": 10000, "hard": false}, "tryon": {"limit": 30, "hard": true}}'::jsonb NOT NULL,
    feed_url TEXT,
    feed_format VARCHAR(16),
    privacy_url TEXT,
    consent_version VARCHAR(16) DEFAULT '2026-11' NOT NULL,
    min_age SMALLINT DEFAULT 16 NOT NULL
"""),
    _table("brand_api_keys", """
    brand_id INTEGER NOT NULL,
    kind VARCHAR(8) NOT NULL,
    key_prefix VARCHAR(16) NOT NULL,
    key_hash CHAR(64) NOT NULL,
    label VARCHAR(100),
    last_used_at TIMESTAMP WITH TIME ZONE,
    revoked_at TIMESTAMP WITH TIME ZONE
"""),
    _table("brand_catalog_syncs", """
    brand_id INTEGER NOT NULL,
    trigger VARCHAR(16) NOT NULL,
    status VARCHAR(12) DEFAULT 'running' NOT NULL,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL,
    finished_at TIMESTAMP WITH TIME ZONE,
    counts JSONB DEFAULT '{}'::jsonb NOT NULL,
    error TEXT,
    tag_batch_id VARCHAR(64)
"""),
    _table("brand_products", """
    brand_id INTEGER NOT NULL,
    sku VARCHAR(128) NOT NULL,
    name VARCHAR(300) NOT NULL,
    description TEXT,
    url TEXT NOT NULL,
    image_url TEXT NOT NULL,
    price NUMERIC(10, 2),
    currency CHAR(3),
    category VARCHAR(16),
    sub_type VARCHAR(48),
    main_colour VARCHAR(16),
    colour_families TEXT[] DEFAULT '{}'::text[] NOT NULL,
    pattern VARCHAR(16),
    pattern_scale VARCHAR(8),
    formality SMALLINT,
    seasons TEXT[] DEFAULT '{}'::text[] NOT NULL,
    fabric VARCHAR(32),
    style_tags TEXT[] DEFAULT '{}'::text[] NOT NULL,
    tryon_category VARCHAR(16),
    in_stock BOOLEAN DEFAULT true NOT NULL,
    tag_status VARCHAR(12) DEFAULT 'pending' NOT NULL,
    content_hash CHAR(64),
    raw JSONB,
    synced_at TIMESTAMP WITH TIME ZONE,
    last_sync_id INTEGER
"""),
    _table("brand_sessions", """
    public_id VARCHAR(32) NOT NULL,
    brand_id INTEGER NOT NULL,
    visitor_hash CHAR(64),
    host_origin VARCHAR(255) NOT NULL,
    language VARCHAR(8) NOT NULL,
    consent_tryon_at TIMESTAMP WITH TIME ZONE,
    consent_version VARCHAR(16),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL
"""),
    _table("brand_events", """
    brand_id INTEGER NOT NULL,
    session_id INTEGER,
    type VARCHAR(32) NOT NULL,
    look_id VARCHAR(32),
    sku VARCHAR(128),
    payload JSONB
"""),
    _table("brand_usage", """
    brand_id INTEGER NOT NULL,
    period CHAR(7) NOT NULL,
    feature VARCHAR(16) NOT NULL,
    count INTEGER DEFAULT 0 NOT NULL
"""),
]

# (table, constraint name, constraint definition)
CONSTRAINTS = [
    ("brands", "uq_brands_slug", "UNIQUE (slug)"),
    ("brand_api_keys", "uq_brand_api_keys_prefix", "UNIQUE (key_prefix)"),
    ("brand_products", "uq_brand_products_brand_sku", "UNIQUE (brand_id, sku)"),
    ("brand_products", "ck_brand_products_formality",
     "CHECK (formality >= 1 AND formality <= 5)"),
    ("brand_sessions", "uq_brand_sessions_public_id", "UNIQUE (public_id)"),
    ("brand_usage", "uq_brand_usage", "UNIQUE (brand_id, period, feature)"),
    # Foreign keys: every brand_id cascades, optional links set null.
    ("brand_api_keys", "fk_brand_api_keys_brand_id",
     "FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE"),
    ("brand_catalog_syncs", "fk_brand_catalog_syncs_brand_id",
     "FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE"),
    ("brand_products", "fk_brand_products_brand_id",
     "FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE"),
    ("brand_products", "fk_brand_products_last_sync_id",
     "FOREIGN KEY (last_sync_id) REFERENCES brand_catalog_syncs (id) ON DELETE SET NULL"),
    ("brand_sessions", "fk_brand_sessions_brand_id",
     "FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE"),
    ("brand_events", "fk_brand_events_brand_id",
     "FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE"),
    ("brand_events", "fk_brand_events_session_id",
     "FOREIGN KEY (session_id) REFERENCES brand_sessions (id) ON DELETE SET NULL"),
    ("brand_usage", "fk_brand_usage_brand_id",
     "FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE"),
]

INDEXES = [
    # Mirrors Base.id index=True
    "CREATE INDEX IF NOT EXISTS ix_brands_id ON brands (id)",
    "CREATE INDEX IF NOT EXISTS ix_brand_api_keys_id ON brand_api_keys (id)",
    "CREATE INDEX IF NOT EXISTS ix_brand_catalog_syncs_id ON brand_catalog_syncs (id)",
    "CREATE INDEX IF NOT EXISTS ix_brand_products_id ON brand_products (id)",
    "CREATE INDEX IF NOT EXISTS ix_brand_sessions_id ON brand_sessions (id)",
    "CREATE INDEX IF NOT EXISTS ix_brand_events_id ON brand_events (id)",
    "CREATE INDEX IF NOT EXISTS ix_brand_usage_id ON brand_usage (id)",
    # Spec section 3
    "CREATE INDEX IF NOT EXISTS ix_brands_status ON brands (status)",
    "CREATE INDEX IF NOT EXISTS ix_brand_api_keys_brand_kind ON brand_api_keys (brand_id, kind)",
    "CREATE INDEX IF NOT EXISTS ix_bp_brand_stock_cat ON brand_products (brand_id, in_stock, category)",
    "CREATE INDEX IF NOT EXISTS ix_bp_colours ON brand_products USING gin (colour_families)",
    "CREATE INDEX IF NOT EXISTS ix_bp_seasons ON brand_products USING gin (seasons)",
    "CREATE INDEX IF NOT EXISTS ix_bp_brand_tag ON brand_products (brand_id, tag_status)",
    "CREATE INDEX IF NOT EXISTS ix_bs_brand_created ON brand_sessions (brand_id, created_at)",
    "CREATE INDEX IF NOT EXISTS ix_bs_expires ON brand_sessions (expires_at)",
    "CREATE INDEX IF NOT EXISTS ix_bs_brand_visitor ON brand_sessions (brand_id, visitor_hash)",
    "CREATE INDEX IF NOT EXISTS ix_be_brand_created ON brand_events (brand_id, created_at)",
    "CREATE INDEX IF NOT EXISTS ix_be_brand_type_created ON brand_events (brand_id, type, created_at)",
    "CREATE INDEX IF NOT EXISTS ix_bcs_brand_started ON brand_catalog_syncs (brand_id, started_at DESC)",
    # Not in the spec: cover the ON DELETE SET NULL foreign keys so deleting
    # a session or a sync does not scan the child table.
    "CREATE INDEX IF NOT EXISTS ix_be_session ON brand_events (session_id)",
    "CREATE INDEX IF NOT EXISTS ix_bp_last_sync ON brand_products (last_sync_id)",
]

# Children first.
DROP_ORDER = [
    "brand_events",
    "brand_sessions",
    "brand_products",
    "brand_catalog_syncs",
    "brand_usage",
    "brand_api_keys",
    "brands",
]


def _add_constraint(table, name, definition):
    return (
        "DO $$\n"
        "BEGIN\n"
        "    IF NOT EXISTS (\n"
        "        SELECT 1 FROM pg_constraint\n"
        f"        WHERE conname = '{name}' AND conrelid = 'public.{table}'::regclass\n"
        "    ) THEN\n"
        f"        ALTER TABLE {table} ADD CONSTRAINT {name} {definition};\n"
        "    END IF;\n"
        "END $$"
    )


def upgrade():
    for statement in TABLES:
        op.execute(statement)
    for table, name, definition in CONSTRAINTS:
        op.execute(_add_constraint(table, name, definition))
    for statement in INDEXES:
        op.execute(statement)


def downgrade():
    for table in DROP_ORDER:
        op.execute(f"DROP TABLE IF EXISTS {table}")
