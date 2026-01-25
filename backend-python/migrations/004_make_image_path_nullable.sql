-- Make image_path nullable for privacy-first approach
-- Photos are stored locally on user's device, not on server

ALTER TABLE outfits ALTER COLUMN image_path DROP NOT NULL;

-- Add comment explaining the privacy approach
COMMENT ON COLUMN outfits.image_path IS 'Optional - null when photos are kept on user device for privacy';
