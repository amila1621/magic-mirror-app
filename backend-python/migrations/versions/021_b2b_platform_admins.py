"""B2B platform admins: platform_admins and platform_admin_tokens

Revision ID: 021_b2b_platform_admins
Revises: 020_b2b_portal_users
Create Date: 2026-12-02

Magic Mirror staff accounts for the portal's admin area (docs/B2B
Implementation Plan.md section 12) and their single-use setup links (hash
only). Idempotent like 015/020: CREATE TABLE IF NOT EXISTS, CREATE INDEX IF
NOT EXISTS, constraints in DO blocks guarded by a pg_constraint lookup.
Columns and names match app/models/platform_admin.py. No existing table is
changed.
"""
from alembic import op

# fmt: off
# Quoted like 015-020: tests/b2b/test_migration_015.py looks for this line.
revision = '021_b2b_platform_admins'
down_revision = '020_b2b_portal_users'
# fmt: on
branch_labels = None
depends_on = None


_BASE_COLUMNS = """
    id SERIAL NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL"""


def _table(name, columns):
    return (
        f"CREATE TABLE IF NOT EXISTS {name} ({columns.rstrip()},{_BASE_COLUMNS},\n"
        f"    CONSTRAINT {name}_pkey PRIMARY KEY (id)\n)"
    )


TABLES = [
    _table("platform_admins", """
    email VARCHAR(254) NOT NULL,
    name VARCHAR(200),
    password_hash VARCHAR(255),
    totp_secret_enc TEXT,
    totp_enabled BOOLEAN DEFAULT false NOT NULL,
    status VARCHAR(16) DEFAULT 'invited' NOT NULL,
    token_version INTEGER DEFAULT 0 NOT NULL,
    last_totp_step BIGINT,
    last_login_at TIMESTAMP WITH TIME ZONE
"""),
    _table("platform_admin_tokens", """
    admin_id INTEGER NOT NULL,
    purpose VARCHAR(16) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE
"""),
]

CONSTRAINTS = [
    ("platform_admins", "uq_platform_admins_email", "UNIQUE (email)"),
    ("platform_admin_tokens", "uq_platform_admin_tokens_hash", "UNIQUE (token_hash)"),
    ("platform_admin_tokens", "fk_platform_admin_tokens_admin_id",
     "FOREIGN KEY (admin_id) REFERENCES platform_admins (id) ON DELETE CASCADE"),
]

INDEXES = [
    # Mirrors Base.id index=True
    "CREATE INDEX IF NOT EXISTS ix_platform_admins_id ON platform_admins (id)",
    "CREATE INDEX IF NOT EXISTS ix_platform_admin_tokens_id ON platform_admin_tokens (id)",
    "CREATE INDEX IF NOT EXISTS ix_platform_admin_tokens_admin ON platform_admin_tokens (admin_id)",
]

DROP_ORDER = ["platform_admin_tokens", "platform_admins"]


def _add_constraint(table, name, definition):
    return (
        "DO $$\n"
        "BEGIN\n"
        "    IF NOT EXISTS (\n"
        "        SELECT 1 FROM pg_constraint\n"
        f"        WHERE conname = '{name}' AND conrelid = 'public.{table}'::regclass\n"
        "    ) THEN\n"
        f"        ALTER TABLE {table} ADD CONSTRAINT {name} {definition};\n"
        "    END IF;\n"
        "END $$"
    )


def upgrade():
    for statement in TABLES:
        op.execute(statement)
    for table, name, definition in CONSTRAINTS:
        op.execute(_add_constraint(table, name, definition))
    for statement in INDEXES:
        op.execute(statement)


def downgrade():
    for table in DROP_ORDER:
        op.execute(f"DROP TABLE IF EXISTS {table}")
