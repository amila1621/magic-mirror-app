"""Make users.password nullable for social auth users

Revision ID: 004_make_password_nullable
Revises: 003_add_stripe_subscription_columns
Create Date: 2026-03-22
"""
from alembic import op
import sqlalchemy as sa

revision = '004_make_password_nullable'
down_revision = '003_add_stripe_subscription_columns'
branch_labels = None
depends_on = None


def upgrade():
    # Clear placeholder passwords first
    op.execute(
        "UPDATE users SET password = NULL WHERE password = 'social_auth_no_password'"
    )
    # Make column nullable
    op.alter_column(
        'users', 'password',
        existing_type=sa.String(255),
        nullable=True
    )


def downgrade():
    # Restore placeholder for any NULLs before making NOT NULL again
    op.execute(
        "UPDATE users SET password = 'social_auth_no_password' WHERE password IS NULL"
    )
    op.alter_column(
        'users', 'password',
        existing_type=sa.String(255),
        nullable=False
    )
