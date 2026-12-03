"""B2B Wardrobe Insights: brand_wardrobe_counts and the session opt-in

Revision ID: 022_b2b_wardrobe_insights
Revises: 021_b2b_platform_admins
Create Date: 2026-12-03

Shopper Wardrobe Insights, Phase 1: anonymous monthly counters of what
consenting shoppers wear (app/models/brand_wardrobe_count.py) and three
nullable/defaulted columns on brand_sessions for the separate opt-in.
Idempotent like 015-021: CREATE TABLE / ADD COLUMN / CREATE INDEX IF NOT
EXISTS, constraints in DO blocks guarded by a pg_constraint lookup. The
feature flag itself lives in brands.enabled_features (JSONB), so no brands
column changes.
"""
from alembic import op

# fmt: off
# Quoted like 015-021: tests/b2b/test_migration_015.py looks for this line.
revision = '022_b2b_wardrobe_insights'
down_revision = '021_b2b_platform_admins'
# fmt: on
branch_labels = None
depends_on = None


TABLES = [
    """CREATE TABLE IF NOT EXISTS brand_wardrobe_counts (
    brand_id INTEGER NOT NULL,
    month DATE NOT NULL,
    kind VARCHAR(8) NOT NULL,
    item_a VARCHAR(64) DEFAULT '' NOT NULL,
    item_b VARCHAR(64) DEFAULT '' NOT NULL,
    scans INTEGER DEFAULT 0 NOT NULL,
    id SERIAL NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    CONSTRAINT brand_wardrobe_counts_pkey PRIMARY KEY (id)
)""",
]

COLUMNS = [
    "ALTER TABLE brand_sessions ADD COLUMN IF NOT EXISTS "
    "consent_insights_at TIMESTAMP WITH TIME ZONE",
    "ALTER TABLE brand_sessions ADD COLUMN IF NOT EXISTS "
    "consent_insights_version VARCHAR(16)",
    "ALTER TABLE brand_sessions ADD COLUMN IF NOT EXISTS "
    "insights_recorded BOOLEAN DEFAULT false NOT NULL",
]

CONSTRAINTS = [
    ("brand_wardrobe_counts", "fk_brand_wardrobe_counts_brand_id",
     "FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE"),
    ("brand_wardrobe_counts", "uq_brand_wardrobe_counts_cell",
     "UNIQUE (brand_id, month, kind, item_a, item_b)"),
    ("brand_wardrobe_counts", "ck_brand_wardrobe_counts_kind",
     "CHECK (kind IN ('scan', 'item', 'pair'))"),
]

INDEXES = [
    # Mirrors Base.id index=True
    "CREATE INDEX IF NOT EXISTS ix_brand_wardrobe_counts_id ON brand_wardrobe_counts (id)",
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
    for statement in TABLES + COLUMNS:
        op.execute(statement)
    for table, name, definition in CONSTRAINTS:
        op.execute(_add_constraint(table, name, definition))
    for statement in INDEXES:
        op.execute(statement)


def downgrade():
    op.execute("DROP TABLE IF EXISTS brand_wardrobe_counts")
    for column in ("insights_recorded", "consent_insights_version", "consent_insights_at"):
        op.execute(f"ALTER TABLE brand_sessions DROP COLUMN IF EXISTS {column}")
