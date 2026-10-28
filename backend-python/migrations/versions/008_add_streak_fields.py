"""Add streak fields to users table

Revision ID: 008_add_streak_fields
Revises: 007_add_contact_messages
Create Date: 2026-05-15
"""
from alembic import op
import sqlalchemy as sa

revision = '008_add_streak_fields'
down_revision = '007_add_contact_messages'
branch_labels = None
depends_on = None

def upgrade():
    op.add_column('users', sa.Column('current_streak', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('users', sa.Column('longest_streak', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('users', sa.Column('last_analysis_date', sa.Date(), nullable=True))
    op.add_column('users', sa.Column('total_analyses_count', sa.Integer(), nullable=False, server_default='0'))

def downgrade():
    op.drop_column('users', 'current_streak')
    op.drop_column('users', 'longest_streak')
    op.drop_column('users', 'last_analysis_date')
    op.drop_column('users', 'total_analyses_count')
