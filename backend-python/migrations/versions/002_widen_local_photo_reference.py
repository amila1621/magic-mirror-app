"""Widen outfits.local_photo_reference from VARCHAR(255) to TEXT

Revision ID: 002_widen_local_photo_reference
Revises: 001_add_feature_quota_usage
Create Date: 2026-03-16

iOS/Android file URIs regularly exceed 255 characters, causing silent truncation
or DB errors when saving outfit thumbnails. Widening to TEXT fixes this.
"""
from alembic import op
import sqlalchemy as sa

revision = '002_widen_local_photo_reference'
down_revision = '001_add_feature_quota_usage'
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column(
        'outfits',
        'local_photo_reference',
        type_=sa.Text(),
        existing_type=sa.String(255),
        existing_nullable=True,
    )


def downgrade():
    op.alter_column(
        'outfits',
        'local_photo_reference',
        type_=sa.String(255),
        existing_type=sa.Text(),
        existing_nullable=True,
    )
