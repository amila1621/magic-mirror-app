"""add style_profile table

Revision ID: 006_add_style_profile
Revises: 005_add_user_role
Create Date: 2026-05-03
"""

from alembic import op
import sqlalchemy as sa

revision = '006_add_style_profile'
down_revision = '005_add_user_role'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'style_profiles',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('style_archetype', sa.String(length=200), nullable=True),
        sa.Column('fashion_sense', sa.Text(), nullable=True),
        sa.Column('strengths', sa.JSON(), nullable=True),
        sa.Column('improvements', sa.JSON(), nullable=True),
        sa.Column('based_on', sa.Integer(), nullable=True, default=0),
        sa.Column('generated_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', name='uq_style_profiles_user_id'),
    )
    op.create_index('ix_style_profiles_user_id', 'style_profiles', ['user_id'], unique=True)


def downgrade():
    op.drop_index('ix_style_profiles_user_id', table_name='style_profiles')
    op.drop_table('style_profiles')
