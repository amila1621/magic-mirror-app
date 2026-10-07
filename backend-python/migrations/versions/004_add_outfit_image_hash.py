"""Add outfits.image_hash for duplicate-photo detection

Revision ID: 004_add_outfit_image_hash
Revises: 003_add_stripe_subscription_columns
Create Date: 2026-10-07

The Outfit model gained a nullable, indexed image_hash column in the new-ui
merge (234d41f) without a migration, so outfit queries fail on databases
that lack it. IF NOT EXISTS keeps this safe on databases where the column
was already added by hand.
"""
from alembic import op

revision = '004_add_outfit_image_hash'
down_revision = '003_add_stripe_subscription_columns'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TABLE outfits ADD COLUMN IF NOT EXISTS image_hash VARCHAR(64)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_outfits_image_hash ON outfits (image_hash)")


def downgrade():
    op.execute("DROP INDEX IF EXISTS ix_outfits_image_hash")
    op.execute("ALTER TABLE outfits DROP COLUMN IF EXISTS image_hash")
