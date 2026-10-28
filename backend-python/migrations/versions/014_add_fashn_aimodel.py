"""Add FASHN to the aimodel enum for virtual try-on usage records

Revision ID: 014_add_fashn_aimodel
Revises: 013_wardrobe_dedup_cleanup
Create Date: 2026-10-27

feature_usage.ai_model_used is a native PostgreSQL enum (SQLAlchemy's default
name "aimodel") holding member NAMES, so the AIModel.FASHN member is stored as
'FASHN'. Production already has the value (added by hand), so the statement is
guarded with IF NOT EXISTS.

Formerly repo revision 005_add_fashn_aimodel (on top of the repo-only
004_add_outfit_image_hash); moved onto the reconciled chain in B2B Phase 0
(P0-02). See migrations/CHAIN.md.

ALTER TYPE ... ADD VALUE cannot run inside a transaction block before
PostgreSQL 12, and even on 12+ the new value cannot be used in the same
transaction, so it runs in an autocommit block (env.py wraps migrations in a
transaction; autocommit_block commits it, runs this statement, then reopens
it). Postgres cannot drop enum values, so downgrade is a no-op.
"""
from alembic import op

revision = '014_add_fashn_aimodel'
down_revision = '013_wardrobe_dedup_cleanup'
branch_labels = None
depends_on = None


def upgrade():
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE aimodel ADD VALUE IF NOT EXISTS 'FASHN'")


def downgrade():
    pass
