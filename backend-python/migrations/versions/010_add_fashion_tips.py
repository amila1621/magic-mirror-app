"""Create fashion_tips table for loading screen tips

Revision ID: 010_add_fashion_tips
Revises: 009_add_push_notification_fields
Create Date: 2026-05-16
"""
from alembic import op
import sqlalchemy as sa

revision = '010_add_fashion_tips'
down_revision = '009_add_push_notification_fields'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'fashion_tips',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('tip_text', sa.Text(), nullable=False),
        sa.Column('category', sa.String(50), nullable=False, server_default='loading'),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='true'),
        sa.Column('display_order', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('language', sa.String(10), nullable=True, server_default='en'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_fashion_tips_category_active', 'fashion_tips', ['category', 'is_active'])


def downgrade():
    op.drop_index('ix_fashion_tips_category_active', table_name='fashion_tips')
    op.drop_table('fashion_tips')
