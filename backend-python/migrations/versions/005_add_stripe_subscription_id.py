"""Add stripe_subscription_id to users table

Revision ID: 005_add_stripe_subscription_id
Revises: 003_add_subscription_fields_to_users
Create Date: 2026-03-17

Adds stripe_subscription_id column to users table to track the active
Stripe Subscription object ID for cancel and portal operations.
Note: 004 is a raw SQL migration (not in Alembic chain), so we revise from 003.
"""
from alembic import op
import sqlalchemy as sa

revision = '005_add_stripe_subscription_id'
down_revision = '003_add_subscription_fields_to_users'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        'users',
        sa.Column('stripe_subscription_id', sa.String(255), nullable=True, unique=True),
    )


def downgrade() -> None:
    op.drop_column('users', 'stripe_subscription_id')
