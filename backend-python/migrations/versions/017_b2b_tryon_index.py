"""B2B try-on: partial index for the daily try-on caps

Revision ID: 017_b2b_tryon_index
Revises: 016_b2b_product_tags
Create Date: 2026-10-30

The try-on daily caps (global, per brand, per widget session, per client)
count today's tryon_started rows of brand_events on every /tryon
(app/services/brand_tryon_service.py). This partial index keeps that a scan
of today's few try-ons instead of every event. Declared on the model too
(app/models/brand_event.py), so create_all builds the same index.

Idempotent like 015 and 016: CREATE INDEX IF NOT EXISTS, so it applies on top
of a database where create_all already made it.
"""

from alembic import op

# fmt: off
# Quoted like 015/016: tests/b2b/test_migration_015.py looks for this line.
revision = '017_b2b_tryon_index'
down_revision = '016_b2b_product_tags'
# fmt: on
branch_labels = None
depends_on = None


def upgrade():
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_be_tryon_started_created "
        "ON brand_events (created_at) WHERE type = 'tryon_started'"
    )


def downgrade():
    op.execute("DROP INDEX IF EXISTS ix_be_tryon_started_created")
