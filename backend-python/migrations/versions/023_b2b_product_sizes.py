"""B2B size advice S1-01: brand_product_sizes

Revision ID: 023_b2b_product_sizes
Revises: 022_b2b_wardrobe_insights
Create Date: 2026-12-10

One row per size of a catalog product (app/models/brand_product_size.py):
size label, size system, the variant SKU the shop's cart knows, stock and
order. Filled by feed sync, file import and the server push. Idempotent like
015-022: CREATE TABLE / CREATE INDEX IF NOT EXISTS, constraints in DO blocks
guarded by a pg_constraint lookup. No existing table changes.
"""
from alembic import op

# fmt: off
# Quoted like 015-022: tests/b2b/test_migration_015.py looks for this line.
revision = '023_b2b_product_sizes'
down_revision = '022_b2b_wardrobe_insights'
# fmt: on
branch_labels = None
depends_on = None


TABLES = [
    """CREATE TABLE IF NOT EXISTS brand_product_sizes (
    brand_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    variant_sku VARCHAR(128) NOT NULL,
    size_label VARCHAR(32) NOT NULL,
    size_system VARCHAR(3),
    in_stock BOOLEAN DEFAULT true NOT NULL,
    sort_order SMALLINT DEFAULT 0 NOT NULL,
    id SERIAL NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    CONSTRAINT brand_product_sizes_pkey PRIMARY KEY (id)
)""",
]

CONSTRAINTS = [
    ("brand_product_sizes", "fk_brand_product_sizes_brand_id",
     "FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE"),
    ("brand_product_sizes", "fk_brand_product_sizes_product_id",
     "FOREIGN KEY (product_id) REFERENCES brand_products (id) ON DELETE CASCADE"),
    ("brand_product_sizes", "uq_brand_product_sizes_product_variant",
     "UNIQUE (product_id, variant_sku)"),
]

INDEXES = [
    # Mirrors Base.id index=True
    "CREATE INDEX IF NOT EXISTS ix_brand_product_sizes_id ON brand_product_sizes (id)",
    "CREATE INDEX IF NOT EXISTS ix_bps_brand_variant "
    "ON brand_product_sizes (brand_id, variant_sku)",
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
    op.execute("DROP TABLE IF EXISTS brand_product_sizes")
