"""Add role column to users table

Revision ID: 005_add_user_role
Revises: 004_make_password_nullable
Create Date: 2026-03-25
"""
from alembic import op
import sqlalchemy as sa

revision = '005_add_user_role'
down_revision = '004_make_password_nullable'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        'users',
        sa.Column('role', sa.String(20), nullable=False, server_default='user')
    )


def downgrade():
    op.drop_column('users', 'role')
