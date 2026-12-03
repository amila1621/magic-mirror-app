-- One-off data fix: remove garment attributes from item_scanned events.
--
-- Until this release, every /recognize scan stored {category, main_colour}
-- in brand_events.payload without an analytics consent. The code no longer
-- writes them (item_scanned has an empty payload whitelist); this clears the
-- rows written before. The rows themselves stay, for scan counts.
--
-- NOT an Alembic revision: it destroys data, so it runs by hand, once, after
-- explicit approval and a backup of brand_events. It is idempotent.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f b2b_clear_item_scanned_payload.sql

BEGIN;

SELECT count(*) AS rows_to_clear
FROM brand_events
WHERE type = 'item_scanned' AND payload IS NOT NULL;

UPDATE brand_events
SET payload = NULL
WHERE type = 'item_scanned' AND payload IS NOT NULL;

SELECT count(*) AS rows_left_with_payload
FROM brand_events
WHERE type = 'item_scanned' AND payload IS NOT NULL;

COMMIT;
