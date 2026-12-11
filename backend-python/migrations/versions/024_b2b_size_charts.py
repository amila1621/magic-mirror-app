"""B2B size advice S1-02: brand_size_charts, brand_size_chart_rows, brand_products.size_chart_id

Revision ID: 024_b2b_size_charts
Revises: 023_b2b_product_sizes
Create Date: 2026-12-10

Size charts per brand, category and audience, with centimetre ranges per size
and measurement (app/models/brand_size_chart.py), and a nullable per-product
chart. Idempotent like 015-023: CREATE TABLE / ADD COLUMN / CREATE INDEX IF
NOT EXISTS, constraints in DO blocks guarded by a pg_constraint lookup.
Value lists are copied here, not imported, so the migration stays fixed.
"""
from alembic import op

# fmt: off
# Quoted like 015-023: tests/b2b/test_migration_015.py looks for this line.
revision = '024_b2b_size_charts'
down_revision = '023_b2b_product_sizes'
# fmt: on
branch_labels = None
depends_on = None


TABLES = [
    """CREATE TABLE IF NOT EXISTS brand_size_charts (
    brand_id INTEGER NOT NULL,
    name VARCHAR(100) NOT NULL,
    category VARCHAR(16) NOT NULL,
    audience VARCHAR(8) DEFAULT 'all' NOT NULL,
    size_system VARCHAR(3),
    kind VARCHAR(8) DEFAULT 'body' NOT NULL,
    source VARCHAR(12) NOT NULL,
    status VARCHAR(10) DEFAULT 'pending' NOT NULL,
    is_default BOOLEAN DEFAULT false NOT NULL,
    id SERIAL NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    CONSTRAINT brand_size_charts_pkey PRIMARY KEY (id)
)""",
    """CREATE TABLE IF NOT EXISTS brand_size_chart_rows (
    chart_id INTEGER NOT NULL,
    size_label VARCHAR(32) NOT NULL,
    measurement VARCHAR(12) NOT NULL,
    min_cm NUMERIC(5, 1) NOT NULL,
    max_cm NUMERIC(5, 1) NOT NULL,
    sort_order SMALLINT DEFAULT 0 NOT NULL,
    id SERIAL NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    CONSTRAINT brand_size_chart_rows_pkey PRIMARY KEY (id)
)""",
]

COLUMNS = [
    "ALTER TABLE brand_products ADD COLUMN IF NOT EXISTS size_chart_id INTEGER",
]

CONSTRAINTS = [
    ("brand_size_charts", "fk_brand_size_charts_brand_id",
     "FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE"),
    ("brand_size_charts", "uq_brand_size_charts_brand_name",
     "UNIQUE (brand_id, name)"),
    ("brand_size_charts", "ck_brand_size_charts_category",
     "CHECK (category IN ('top', 'knitwear', 'bottom', 'dress', 'jumpsuit', 'outerwear'))"),
    ("brand_size_charts", "ck_brand_size_charts_audience",
     "CHECK (audience IN ('women', 'men', 'unisex', 'kids', 'all'))"),
    ("brand_size_charts", "ck_brand_size_charts_kind",
     "CHECK (kind IN ('body', 'garment'))"),
    ("brand_size_charts", "ck_brand_size_charts_source",
     "CHECK (source IN ('upload', 'extracted', 'manual'))"),
    ("brand_size_charts", "ck_brand_size_charts_status",
     "CHECK (status IN ('pending', 'approved'))"),
    ("brand_size_chart_rows", "fk_brand_size_chart_rows_chart_id",
     "FOREIGN KEY (chart_id) REFERENCES brand_size_charts (id) ON DELETE CASCADE"),
    ("brand_size_chart_rows", "uq_brand_size_chart_rows_cell",
     "UNIQUE (chart_id, size_label, measurement)"),
    ("brand_size_chart_rows", "ck_brand_size_chart_rows_measurement",
     "CHECK (measurement IN ('chest', 'waist', 'hip', 'shoulder', 'inseam', 'length', "
     "'sleeve'))"),
    ("brand_size_chart_rows", "ck_brand_size_chart_rows_range",
     "CHECK (min_cm > 0 AND min_cm <= max_cm AND max_cm < 300)"),
    ("brand_products", "fk_brand_products_size_chart_id",
     "FOREIGN KEY (size_chart_id) REFERENCES brand_size_charts (id) ON DELETE SET NULL"),
]

INDEXES = [
    # Mirror Base.id index=True
    "CREATE INDEX IF NOT EXISTS ix_brand_size_charts_id ON brand_size_charts (id)",
    "CREATE INDEX IF NOT EXISTS ix_brand_size_chart_rows_id ON brand_size_chart_rows (id)",
    # One default chart per brand, category and audience
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_bsc_default "
    "ON brand_size_charts (brand_id, category, audience) WHERE is_default",
    "CREATE INDEX IF NOT EXISTS ix_bp_size_chart ON brand_products (size_chart_id)",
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
    op.execute("ALTER TABLE brand_products DROP COLUMN IF EXISTS size_chart_id")
    op.execute("DROP TABLE IF EXISTS brand_size_chart_rows")
    op.execute("DROP TABLE IF EXISTS brand_size_charts")
