# Alembic revision chain

Reconciled in B2B Phase 0 (task P0-02), 2026-10-28, against a read-only
inspection of production: the 16 revision files on the server and a
`pg_dump --schema-only` of the production database.

## Linear chain (single head)

```
<base>
 -> 001_add_feature_quota_usage              server, verbatim (no-op baseline)
 -> 002_widen_local_photo_reference          server, verbatim (repo copy was already identical)
 -> 003_add_subscription_fields_to_users     server, verbatim
 -> 005_add_stripe_subscription_id           server, verbatim
 -> 003_add_stripe_subscription_columns      server, RE-POINTED + made idempotent
 -> 004_make_password_nullable               server, verbatim
 -> 005_add_user_role                        server, verbatim
 -> 006_add_style_profile                    server, verbatim
 -> 007_add_contact_messages                 server, verbatim
 -> 008_add_streak_fields                    server, verbatim
 -> 009_add_push_notification_fields         server, verbatim
 -> 010_add_fashion_tips                     server, verbatim
 -> 011_backfill_google_email_verified_at    server, verbatim
 -> 012_add_image_hash_to_outfits            server, verbatim
 -> 013_wardrobe_dedup_cleanup               server, verbatim
 -> 014_add_fashn_aimodel  (head)            repo, new (was repo 005_add_fashn_aimodel)
```

"Verbatim" means byte-identical to the file on the server. Revision IDs are
unchanged throughout. Production references revisions only through the
`alembic_version` table, which is re-stamped once (see below).

The file-name prefixes are not in order. `003_add_stripe_subscription_columns`
runs after `005_add_stripe_subscription_id`. Use `alembic history`, not
`ls`, to see the order.

## What changed and why

### Duplicate `001_add_feature_quota_usage`: kept the no-op file

The server had two files that both declared revision `001_add_feature_quota_usage`:

- `001_add_feature_quota_usage.py` (kept): `upgrade()`/`downgrade()` are
  `pass`. Its docstring says the tables already existed and this revision only
  sets a baseline.
- `001_add_feature_quota_usage_tables.py` (not copied): creates
  `feature_quotas`/`feature_usage` and their enums.

Production matches the no-op version. The tables there were created by
`Base.metadata.create_all` from the models, not by the `_tables` migration:

| Production (`prod-schema.sql`) | What `_tables` would have created |
|---|---|
| Enum labels are member NAMES: `'MMFASHION'`, `'QUICK_SCORE'`, `'DAILY'`, `'PENDING'` ... | lowercase VALUES: `'mmfashion'`, `'quick_score'`, `'daily'`, `'pending'` |
| FKs with no `ON DELETE` action | `ON DELETE CASCADE` / `SET NULL` |
| `quota_limit`, `used_count`, `reset_period`, `status`, `cost_currency`, ... have no server default | server defaults `'0'`, `'monthly'`, `'pending'`, `'USD'` ... |
| `created_at`/`updated_at` are `NOT NULL`, and `id`/timestamps are the last columns (model mixin order) | nullable timestamps; `id` first |
| `ix_feature_usage_*` / `ix_feature_quotas_*` single-column indexes from `index=True` | not created |

If the `_tables` file had run, the app could not read or write those enums,
because SQLAlchemy stores member names. Two files with one revision ID also
make Alembic warn about or reject the revision map. So the `_tables` file is
left out of the repo.

### Side branch folded into the line

On the server, `002` had two children:

- main: `003_add_stripe_subscription_columns` (2026-03-22) -> `004_make_password_nullable` -> ...
- side: `003_add_subscription_fields_to_users` (2026-03-16) -> `005_add_stripe_subscription_id` (2026-03-17), which was a second head

Both branches add the same `users` columns (`stripe_customer_id`,
`stripe_subscription_id`, `subscription_tier`, `subscription_status`). The side
branch is older, and it is the one that matches production and the `User`
model: `UNIQUE` on both Stripe ids (`users_stripe_customer_id_key`,
`users_stripe_subscription_id_key`), and `VARCHAR(20) NOT NULL` for tier and
status. The main-line 003 would have created `VARCHAR(50)` nullable columns
with no unique constraints.

How it was folded (one file changed):

- The side branch now sits directly after `002`, in date order. Neither of its
  files changed: `003_add_subscription_fields_to_users` already revised `002`,
  and `005_add_stripe_subscription_id` already revised it.
- `003_add_stripe_subscription_columns`: `down_revision` changed from
  `002_widen_local_photo_reference` to `005_add_stripe_subscription_id`. Its
  `op.add_column` calls became `ALTER TABLE users ADD COLUMN IF NOT EXISTS ...`,
  so they are no-ops on the line, where the columns already exist. Its
  `downgrade()` is now a no-op, because the columns belong to the side-branch
  revisions below it and their downgrades drop them. The docstring explains the
  change.
- `004_make_password_nullable` still revises
  `003_add_stripe_subscription_columns` and is unchanged.

### Repo-only revisions

- `004_add_outfit_image_hash.py` (repo): removed. Server `012_add_image_hash_to_outfits`
  supersedes it (same `outfits.image_hash VARCHAR(64)` and `ix_outfits_image_hash`).
  It also hung off `003_add_stripe_subscription_columns` and would have formed a
  third branch.
- `005_add_fashn_aimodel.py` (repo): replaced by `014_add_fashn_aimodel.py`
  (`down_revision = '013_wardrobe_dedup_cleanup'`). It runs
  `ALTER TYPE aimodel ADD VALUE IF NOT EXISTS 'FASHN'` in
  `op.get_context().autocommit_block()`. `env.py` wraps every migration in
  `context.begin_transaction()`, so the autocommit block commits that
  transaction, runs the statement, and opens a new one. That is needed before
  PG 12, and on 12+ it keeps the new value usable right away. Production
  (PG 15) already has `'FASHN'`, so this is a no-op there. Downgrade is a no-op
  because Postgres cannot drop enum values.

## Known limitations

1. **No schema baseline.** `001` is a no-op, so the base tables (`users`,
   `outfits`, `wardrobe_items`, ...) are not created by any migration.
   `alembic upgrade head` on an empty database fails at `002`
   (`relation "outfits" does not exist`). To create a new database, let the app
   run `create_all` (or call `Base.metadata.create_all`), then run
   `alembic stamp head`. Do not run `upgrade` from base on a database built by
   `create_all`: `003_add_subscription_fields_to_users` fails on columns that
   already exist.
2. **Four revision IDs are longer than 32 characters.** These are
   `003_add_subscription_fields_to_users` (36), `003_add_stripe_subscription_columns` (35),
   `011_backfill_google_email_verified_at` (37), and `009_add_push_notification_fields` (exactly 32, OK).
   Alembic creates `alembic_version.version_num` as `VARCHAR(32)`, and
   production uses that width too. Running the chain from base therefore fails
   at the first long ID unless `version_num` is widened first. This is probably
   why production never recorded 010-013. Stamping `014_add_fashn_aimodel`
   (21 chars) works. **Every new revision ID must be 32 characters or fewer.**
3. **Latent bug in `004_make_password_nullable` (kept verbatim).** It runs
   `UPDATE users SET password = NULL ...` before `ALTER COLUMN password DROP NOT NULL`,
   so it fails on a database where `password` is still `NOT NULL` and
   `'social_auth_no_password'` rows exist. Production did not hit this because
   the column was already nullable there. Fix it in a new revision only if a
   from-base run is ever needed.
4. **Drift between models and production.** A database built by `create_all`
   from the current models and stamped at head differs from production only in
   objects that migrations add but the models do not declare:
   - server defaults on `users.current_streak`, `longest_streak`,
     `total_analyses_count` (`DEFAULT 0`) and `push_notifications_enabled`
     (`DEFAULT false`), from 008/009
   - indexes `ix_contact_messages_email`, `ix_contact_messages_created_at` (007),
     `ix_fashion_tips_category_active` (010), `ix_wardrobe_item_dedup`, and
     `uq_outfit_user_image_hash` (013)
   - `featuretype` enum label `'chat'` (lowercase), which exists in production
     next to `'CHAT'`. No migration or model creates it, so it was added by hand.

   Declare these in the models, or add them through a future revision, so that
   `create_all`-built databases match production.

## One-time production re-stamp (NOT yet run)

Production's `alembic_version` holds 5 stale rows (`005_add_user_role`,
`006_add_style_profile`, `007_add_contact_messages`, `008_add_streak_fields`,
`009_add_push_notification_fields`). The schema shows everything through
`013` plus `'FASHN'` already applied, which is the state of
`014_add_fashn_aimodel`.

1. Back up first (on the server, using the postgres container's credentials):

   ```bash
   docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc \
     > "backup_pre_restamp_$(date -u +%Y%m%dT%H%M%SZ).dump"
   # Also keep a copy of just the version table:
   docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
     -c "COPY alembic_version TO STDOUT" > alembic_version_pre_restamp.txt
   ```

2. Re-stamp in one transaction:

   ```sql
   BEGIN;
   DELETE FROM alembic_version;
   INSERT INTO alembic_version (version_num) VALUES ('014_add_fashn_aimodel');
   SELECT version_num FROM alembic_version;   -- expect exactly one row
   COMMIT;
   ```

3. Verify:

   ```sql
   SELECT count(*) AS rows, min(version_num) AS version FROM alembic_version;
   -- expect: rows = 1, version = 014_add_fashn_aimodel
   SELECT 'FASHN' = ANY(enum_range(NULL::aimodel)::text[]) AS has_fashn;     -- expect t
   SELECT to_regclass('public.fashion_tips') IS NOT NULL AS has_010,
          to_regclass('public.uq_outfit_user_image_hash') IS NOT NULL AS has_013; -- expect t, t
   ```

   From a checkout of this branch, `alembic current` against production should
   print `014_add_fashn_aimodel (head)`.

Rollback: `BEGIN; DELETE FROM alembic_version; COPY` the saved rows back (or
re-insert the 5 IDs listed above); `COMMIT;`.

## Adding future revisions

- Add new revisions on top of `014_add_fashn_aimodel`. `alembic heads` must
  show exactly one head.
- Revision IDs must be 32 characters or fewer.
- Use guarded, idempotent SQL where the object may already exist
  (`IF NOT EXISTS`, `DO $$ ... $$` checks on `pg_constraint`/`pg_indexes`).
- Apply to production by generating offline SQL, reviewing it, and running it
  through psql. Do not run `alembic upgrade` online against production:

  ```bash
  alembic upgrade 014_add_fashn_aimodel:head --sql > upgrade.sql   # from the current prod revision
  ```

  The generated SQL includes the `UPDATE alembic_version ...` statements, so the
  version table stays in step. Verify with `SELECT version_num FROM alembic_version;`
  afterwards.
- Register any new model in `app/models/__init__.py`. Otherwise neither
  `create_all` nor autogenerate sees it.
