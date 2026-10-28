"""Add stripe and subscription columns to users

Revision ID: 003_add_stripe_subscription_columns
Revises: 005_add_stripe_subscription_id
Create Date: 2026-03-22

RE-POINTED (B2B Phase 0, P0-02). On the server this revision revised
002_widen_local_photo_reference, in parallel with the side branch
003_add_subscription_fields_to_users -> 005_add_stripe_subscription_id, which
left the chain with two heads. Both branches add the same users columns. The
side branch is older (2026-03-16/17) and matches production (UNIQUE
stripe_customer_id / stripe_subscription_id, VARCHAR(20) NOT NULL tier and
status), so it now runs first and this revision follows it.

Every column this revision adds already exists by the time it runs, so the
statements are guarded with IF NOT EXISTS and are no-ops on the linear chain.
Downgrade is a no-op for the same reason: the columns belong to the side-branch
revisions below this one, and their downgrades drop them.
"""
from alembic import op
import sqlalchemy as sa

revision = '003_add_stripe_subscription_columns'
down_revision = '005_add_stripe_subscription_id'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id VARCHAR(255)")
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_subscription_id VARCHAR(255)")
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_tier VARCHAR(50)")
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_status VARCHAR(50)")


def downgrade():
    # The columns are owned by 003_add_subscription_fields_to_users and
    # 005_add_stripe_subscription_id; dropping them here would make those
    # revisions' downgrades fail.
    pass
