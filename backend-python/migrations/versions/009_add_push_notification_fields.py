"""Add push_token and push_notifications_enabled to users

Revision ID: 009_add_push_notification_fields
Revises: 008_add_streak_fields
Create Date: 2026-05-15
"""
from alembic import op
import sqlalchemy as sa

revision = '009_add_push_notification_fields'
down_revision = '008_add_streak_fields'
branch_labels = None
depends_on = None

def upgrade():
    op.add_column('users', sa.Column('push_token', sa.String(512), nullable=True))
    op.add_column('users', sa.Column('push_notifications_enabled', sa.Boolean(), nullable=False, server_default='false'))

def downgrade():
    op.drop_column('users', 'push_token')
    op.drop_column('users', 'push_notifications_enabled')
