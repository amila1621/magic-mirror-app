"""Add feature quota usage

Revision ID: 001_add_feature_quota_usage
Revises:
Create Date: 2026-01-01

Initial migration - tables already exist, this is a no-op to establish migration baseline.
"""
from alembic import op
import sqlalchemy as sa

revision = '001_add_feature_quota_usage'
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
