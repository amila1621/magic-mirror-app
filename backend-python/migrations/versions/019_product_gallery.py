"""B2B try-on: product image gallery and per-product try-on image lock

Revision ID: 019_product_gallery
Revises: 018_b2b_tryon_bulky
Create Date: 2026-11-30

A catalog product carries one try-on image (brand_products.image_url), but a
shop product page usually has several photos. image_urls now holds the full
gallery in feed order; image_url stays the single image sent to FASHN, chosen
from the gallery by app.b2b.tryon_image.select_tryon_image (the front/packshot).
tryon_image_locked marks an admin's manual pick so a re-import keeps it instead
of re-running selection.

Existing rows are backfilled to a one-image gallery (ARRAY[image_url]), which
is exactly what the selector would return, so try-on is unchanged for them.

Idempotent like 015-018: ADD COLUMN IF NOT EXISTS, so it applies on top of a
database where create_all already added the columns.
"""
from alembic import op

# fmt: off
# Quoted like 015-018: tests/b2b/test_migration_015.py looks for this line.
revision = '019_product_gallery'
down_revision = '018_b2b_tryon_bulky'
# fmt: on
branch_labels = None
depends_on = None


def upgrade():
    op.execute(
        "ALTER TABLE brand_products "
        "ADD COLUMN IF NOT EXISTS image_urls TEXT[] NOT NULL DEFAULT '{}'::text[]"
    )
    op.execute(
        "ALTER TABLE brand_products "
        "ADD COLUMN IF NOT EXISTS tryon_image_locked BOOLEAN NOT NULL DEFAULT false"
    )
    # Backfill the gallery for rows imported before this migration: their one
    # image is the try-on image.
    op.execute(
        "UPDATE brand_products SET image_urls = ARRAY[image_url] "
        "WHERE image_urls = '{}'::text[]"
    )


def downgrade():
    op.execute("ALTER TABLE brand_products DROP COLUMN IF EXISTS tryon_image_locked")
    op.execute("ALTER TABLE brand_products DROP COLUMN IF EXISTS image_urls")
