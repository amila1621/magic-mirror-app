"""Add subscription fields to users table

Revision ID: 003_add_subscription_fields_to_users
Revises: 002_widen_local_photo_reference
Create Date: 2026-03-16

Adds stripe_customer_id, subscription_tier, and subscription_status columns
to the users table to support Stripe-based subscription management.
"""
from alembic import op
import sqlalchemy as sa

revision = '003_add_subscription_fields_to_users'
down_revision = '002_widen_local_photo_reference'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        'users',
        sa.Column('stripe_customer_id', sa.String(255), nullable=True, unique=True),
    )
    op.add_column(
        'users',
        sa.Column(
            'subscription_tier',
            sa.String(20),
            nullable=False,
            server_default='free',
        ),
    )
    op.add_column(
        'users',
        sa.Column(
            'subscription_status',
            sa.String(20),
            nullable=False,
            server_default='none',
        ),
    )


def downgrade() -> None:
    op.drop_column('users', 'subscription_status')
    op.drop_column('users', 'subscription_tier')
    op.drop_column('users', 'stripe_customer_id')
