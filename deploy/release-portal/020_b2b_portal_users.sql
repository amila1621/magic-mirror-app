BEGIN;

-- Running upgrade 019_product_gallery -> 020_b2b_portal_users

CREATE TABLE IF NOT EXISTS brand_users (
    brand_id INTEGER NOT NULL,
    email VARCHAR(254) NOT NULL,
    name VARCHAR(200),
    password_hash VARCHAR(255),
    role VARCHAR(16) NOT NULL,
    status VARCHAR(16) DEFAULT 'invited' NOT NULL,
    token_version INTEGER DEFAULT 0 NOT NULL,
    last_login_at TIMESTAMP WITH TIME ZONE,
    password_changed_at TIMESTAMP WITH TIME ZONE,
    id SERIAL NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    CONSTRAINT brand_users_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS brand_user_tokens (
    user_id INTEGER NOT NULL,
    brand_id INTEGER NOT NULL,
    purpose VARCHAR(16) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    id SERIAL NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    CONSTRAINT brand_user_tokens_pkey PRIMARY KEY (id)
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'uq_brand_users_email' AND conrelid = 'public.brand_users'::regclass
    ) THEN
        ALTER TABLE brand_users ADD CONSTRAINT uq_brand_users_email UNIQUE (email);
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'uq_brand_user_tokens_hash' AND conrelid = 'public.brand_user_tokens'::regclass
    ) THEN
        ALTER TABLE brand_user_tokens ADD CONSTRAINT uq_brand_user_tokens_hash UNIQUE (token_hash);
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_brand_users_brand_id' AND conrelid = 'public.brand_users'::regclass
    ) THEN
        ALTER TABLE brand_users ADD CONSTRAINT fk_brand_users_brand_id FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_brand_user_tokens_user_id' AND conrelid = 'public.brand_user_tokens'::regclass
    ) THEN
        ALTER TABLE brand_user_tokens ADD CONSTRAINT fk_brand_user_tokens_user_id FOREIGN KEY (user_id) REFERENCES brand_users (id) ON DELETE CASCADE;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_brand_user_tokens_brand_id' AND conrelid = 'public.brand_user_tokens'::regclass
    ) THEN
        ALTER TABLE brand_user_tokens ADD CONSTRAINT fk_brand_user_tokens_brand_id FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS ix_brand_users_id ON brand_users (id);

CREATE INDEX IF NOT EXISTS ix_brand_user_tokens_id ON brand_user_tokens (id);

CREATE INDEX IF NOT EXISTS ix_brand_users_brand_id ON brand_users (brand_id);

CREATE INDEX IF NOT EXISTS ix_brand_user_tokens_user_purpose ON brand_user_tokens (user_id, purpose);

UPDATE alembic_version SET version_num='020_b2b_portal_users' WHERE alembic_version.version_num = '019_product_gallery';

COMMIT;

