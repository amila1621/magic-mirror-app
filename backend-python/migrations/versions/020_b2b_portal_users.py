"""B2B brand portal: brand_users and brand_user_tokens

Revision ID: 020_b2b_portal_users
Revises: 019_product_gallery
Create Date: 2026-12-01

Brand staff accounts for the portal (docs/B2B Implementation Plan.md section
11.2) and their single-use invite / password-reset tokens (hash only).

Idempotent like 015: CREATE TABLE IF NOT EXISTS, CREATE INDEX IF NOT EXISTS,
constraints in DO blocks guarded by a pg_constraint lookup, so it applies on
top of a database where create_all already made the tables, and applying the
offline SQL twice is a no-op. Columns and names match app/models/brand_user.py.
No existing table is changed.
"""
from alembic import op

# fmt: off
# Quoted like 015-019: tests/b2b/test_migration_015.py looks for this line.
revision = '020_b2b_portal_users'
down_revision = '019_product_gallery'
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
    _table("brand_users", """
    brand_id INTEGER NOT NULL,
    email VARCHAR(254) NOT NULL,
    name VARCHAR(200),
    password_hash VARCHAR(255),
    role VARCHAR(16) NOT NULL,
    status VARCHAR(16) DEFAULT 'invited' NOT NULL,
    token_version INTEGER DEFAULT 0 NOT NULL,
    last_login_at TIMESTAMP WITH TIME ZONE,
    password_changed_at TIMESTAMP WITH TIME ZONE
"""),
    _table("brand_user_tokens", """
    user_id INTEGER NOT NULL,
    brand_id INTEGER NOT NULL,
    purpose VARCHAR(16) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE
"""),
]

CONSTRAINTS = [
    ("brand_users", "uq_brand_users_email", "UNIQUE (email)"),
    ("brand_user_tokens", "uq_brand_user_tokens_hash", "UNIQUE (token_hash)"),
    ("brand_users", "fk_brand_users_brand_id",
     "FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE"),
    ("brand_user_tokens", "fk_brand_user_tokens_user_id",
     "FOREIGN KEY (user_id) REFERENCES brand_users (id) ON DELETE CASCADE"),
    ("brand_user_tokens", "fk_brand_user_tokens_brand_id",
     "FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE"),
]

INDEXES = [
    # Mirrors Base.id index=True
    "CREATE INDEX IF NOT EXISTS ix_brand_users_id ON brand_users (id)",
    "CREATE INDEX IF NOT EXISTS ix_brand_user_tokens_id ON brand_user_tokens (id)",
    "CREATE INDEX IF NOT EXISTS ix_brand_users_brand_id ON brand_users (brand_id)",
    "CREATE INDEX IF NOT EXISTS ix_brand_user_tokens_user_purpose "
    "ON brand_user_tokens (user_id, purpose)",
]

# Children first.
DROP_ORDER = ["brand_user_tokens", "brand_users"]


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
