"""B2B try-on: per-product bulky flag for FASHN segmentation_free

Revision ID: 018_b2b_tryon_bulky
Revises: 017_b2b_tryon_index
Create Date: 2026-11-27

FASHN tryon-v1.6 defaults to segmentation_free=true: it fits the garment
without removing the clothes in the shopper's photo, so a fitted top tried on
a photo with a baggy jacket keeps the jacket's shape. The try-on now sends
segmentation_free=false (remove the original clothes first) except for layered
or bulky garments. brand_products.tryon_bulky is the per-product override:
NULL derives it from category and sub-type (app.b2b.vocabulary.tryon_bulky_for).

Idempotent like 015-017: ADD COLUMN IF NOT EXISTS, so it applies on top of a
database where create_all already added it.
"""
from alembic import op

# fmt: off
# Quoted like 015-017: tests/b2b/test_migration_015.py looks for this line.
revision = '018_b2b_tryon_bulky'
down_revision = '017_b2b_tryon_index'
# fmt: on
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TABLE brand_products ADD COLUMN IF NOT EXISTS tryon_bulky BOOLEAN")


def downgrade():
    op.execute("ALTER TABLE brand_products DROP COLUMN IF EXISTS tryon_bulky")
