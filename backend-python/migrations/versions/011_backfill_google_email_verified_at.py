"""Backfill email_verified_at for Google/Apple OAuth users

Google and Apple OAuth already verify the user's email before returning a token.
The register_social_user() method was not setting email_verified_at for social
users, leaving all 26 existing Google users with NULL. This migration backfills it.

Revision ID: 011_backfill_google_email_verified_at
Revises: 010_add_fashion_tips
Create Date: 2026-05-20
"""
from alembic import op

revision = '011_backfill_google_email_verified_at'
down_revision = '010_add_fashion_tips'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        UPDATE users
        SET email_verified_at = NOW()
        WHERE provider IN ('google', 'apple')
          AND email_verified_at IS NULL
          AND is_active = TRUE
    """)


def downgrade():
    pass
