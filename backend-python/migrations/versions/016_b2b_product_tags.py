"""B2B product tags: audience, collection, fit, occasions

Revision ID: 016_b2b_product_tags
Revises: 015_b2b_core
Create Date: 2026-10-28

The broader shop-agnostic vocabulary (docs/B2B Implementation Plan.md
section 3.8) adds four product tags to brand_products:
  - audience   women | men | unisex | kids
  - collection SS26, AW25, PF, RS, HO, core (app.b2b.vocabulary.COLLECTION_RE)
  - fit        skinny .. cropped
  - occasions  TEXT[] of the Occasion vocabulary, GIN-indexed
The other vocabulary changes (more categories, sub-types, colours, patterns,
materials in the existing fabric column) need no schema change.

Idempotent like 015: ADD COLUMN IF NOT EXISTS and CREATE INDEX IF NOT EXISTS,
so it applies on top of a database where create_all already added them.
"""
from alembic import op

revision = '016_b2b_product_tags'
down_revision = '015_b2b_core'
branch_labels = None
depends_on = None


STATEMENTS = [
    "ALTER TABLE brand_products ADD COLUMN IF NOT EXISTS audience VARCHAR(8)",
    "ALTER TABLE brand_products ADD COLUMN IF NOT EXISTS collection VARCHAR(8)",
    "ALTER TABLE brand_products ADD COLUMN IF NOT EXISTS fit VARCHAR(12)",
    "ALTER TABLE brand_products ADD COLUMN IF NOT EXISTS "
    "occasions TEXT[] DEFAULT '{}'::text[] NOT NULL",
    "CREATE INDEX IF NOT EXISTS ix_bp_occasions ON brand_products USING gin (occasions)",
]


def upgrade():
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade():
    op.execute("DROP INDEX IF EXISTS ix_bp_occasions")
    for column in ("occasions", "fit", "collection", "audience"):
        op.execute(f"ALTER TABLE brand_products DROP COLUMN IF EXISTS {column}")
