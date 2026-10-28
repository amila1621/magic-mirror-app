"""wardrobe dedup cleanup and outfit partial unique index

Revision ID: 013_wardrobe_dedup_cleanup
Revises: 012_add_image_hash_to_outfits
Create Date: 2026-05-24
"""
from alembic import op
import sqlalchemy as sa

revision = '013_wardrobe_dedup_cleanup'
down_revision = '012_add_image_hash_to_outfits'
branch_labels = None
depends_on = None


def upgrade():
    # Step 1 — Deduplicate wardrobe_items
    # Keep the row with the highest wear_count per (user_id, item_category, item_type, primary_color).
    # For ties on wear_count, keep the oldest (lowest id).
    op.execute(sa.text("""
        DELETE FROM wardrobe_items
        WHERE id NOT IN (
            SELECT DISTINCT ON (user_id, item_category, item_type, primary_color)
                id
            FROM wardrobe_items
            ORDER BY user_id, item_category, item_type, primary_color,
                     wear_count DESC NULLS LAST,
                     id ASC
        )
    """))

    # Step 2 — Partial unique index on outfits to prevent duplicate records per user + image
    op.execute(sa.text("""
        CREATE UNIQUE INDEX IF NOT EXISTS uq_outfit_user_image_hash
        ON outfits (user_id, image_hash)
        WHERE image_hash IS NOT NULL
    """))

    # Step 3 — Composite index on wardrobe_items to speed up upsert fuzzy-match queries
    op.execute(sa.text("""
        CREATE INDEX IF NOT EXISTS ix_wardrobe_item_dedup
        ON wardrobe_items (user_id, item_category)
    """))


def downgrade():
    op.execute(sa.text("DROP INDEX IF EXISTS uq_outfit_user_image_hash"))
    op.execute(sa.text("DROP INDEX IF EXISTS ix_wardrobe_item_dedup"))
    # NOTE: deleted duplicate wardrobe_items rows are not restored — that data is permanently gone.
