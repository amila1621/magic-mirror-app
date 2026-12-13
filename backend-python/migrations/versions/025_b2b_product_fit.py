"""B2B size advice S1-04: brand_product_fit

Revision ID: 025_b2b_product_fit
Revises: 024_b2b_size_charts
Create Date: 2026-12-13

How a product fits: runs small, true to size or runs large, and a short note
per widget language (app/models/brand_product_fit.py). One row per product.
The Phase 4 columns (note_key, n_reviews, n_returns, source 'generated') are
created now, so the fit-note job needs no migration. Idempotent like 015-024:
CREATE TABLE / CREATE INDEX IF NOT EXISTS, constraints in DO blocks guarded
by a pg_constraint lookup. Value lists are copied here, not imported, so the
migration stays fixed.
"""
from alembic import op

# fmt: off
# Quoted like 015-024: tests/b2b/test_migration_015.py looks for this line.
revision = '025_b2b_product_fit'
down_revision = '024_b2b_size_charts'
# fmt: on
branch_labels = None
depends_on = None


TABLES = [
    """CREATE TABLE IF NOT EXISTS brand_product_fit (
    brand_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    fit_shift VARCHAR(16),
    shift_steps SMALLINT DEFAULT 0 NOT NULL,
    note_key VARCHAR(32),
    notes JSONB DEFAULT '{}'::jsonb NOT NULL,
    source VARCHAR(10) DEFAULT 'manual' NOT NULL,
    n_reviews INTEGER DEFAULT 0 NOT NULL,
    n_returns INTEGER DEFAULT 0 NOT NULL,
    id SERIAL NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    CONSTRAINT brand_product_fit_pkey PRIMARY KEY (id)
)""",
]

CONSTRAINTS = [
    ("brand_product_fit", "fk_brand_product_fit_brand_id",
     "FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE"),
    ("brand_product_fit", "fk_brand_product_fit_product_id",
     "FOREIGN KEY (product_id) REFERENCES brand_products (id) ON DELETE CASCADE"),
    ("brand_product_fit", "uq_brand_product_fit_product",
     "UNIQUE (product_id)"),
    ("brand_product_fit", "ck_brand_product_fit_shift",
     "CHECK (fit_shift IN ('runs_small', 'true_to_size', 'runs_large'))"),
    ("brand_product_fit", "ck_brand_product_fit_source",
     "CHECK (source IN ('manual', 'generated'))"),
    ("brand_product_fit", "ck_brand_product_fit_steps",
     "CHECK (shift_steps BETWEEN -2 AND 2)"),
]

INDEXES = [
    # Mirror Base.id index=True
    "CREATE INDEX IF NOT EXISTS ix_brand_product_fit_id ON brand_product_fit (id)",
    "CREATE INDEX IF NOT EXISTS ix_bpf_brand ON brand_product_fit (brand_id)",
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
    op.execute("DROP TABLE IF EXISTS brand_product_fit")
