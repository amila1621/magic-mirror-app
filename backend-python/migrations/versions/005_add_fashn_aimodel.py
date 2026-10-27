"""Add FASHN to the aimodel enum for virtual try-on usage records

Revision ID: 005_add_fashn_aimodel
Revises: 004_add_outfit_image_hash
Create Date: 2026-10-27

feature_usage.ai_model_used is a native PostgreSQL enum (SQLAlchemy's default
name "aimodel") holding member NAMES, so the new AIModel.FASHN member is
stored as 'FASHN'. ADD VALUE cannot run inside a transaction block on older
PostgreSQL versions, hence the autocommit block. Postgres cannot drop enum
values, so downgrade is a no-op.
"""
from alembic import op

revision = '005_add_fashn_aimodel'
down_revision = '004_add_outfit_image_hash'
branch_labels = None
depends_on = None


def upgrade():
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE aimodel ADD VALUE IF NOT EXISTS 'FASHN'")


def downgrade():
    pass
