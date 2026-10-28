"""add image_hash to outfits for deduplication

Revision ID: 012_add_image_hash_to_outfits
Revises: 011_backfill_google_email_verified_at
Create Date: 2026-05-22
"""
from alembic import op
import sqlalchemy as sa

revision = '012_add_image_hash_to_outfits'
down_revision = '011_backfill_google_email_verified_at'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('outfits', sa.Column('image_hash', sa.String(64), nullable=True))
    op.create_index('ix_outfits_image_hash', 'outfits', ['image_hash'])


def downgrade():
    op.drop_index('ix_outfits_image_hash', table_name='outfits')
    op.drop_column('outfits', 'image_hash')
