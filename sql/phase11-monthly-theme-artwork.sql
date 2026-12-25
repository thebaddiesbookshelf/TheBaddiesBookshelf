-- Add an optional public artwork URL to the existing monthly schedule.
-- Existing months, drafts, publication state, and activity entries are preserved.
BEGIN;
ALTER TABLE public.tbb_monthly_activity_themes
  ADD COLUMN IF NOT EXISTS image_url text NOT NULL DEFAULT ''
  CHECK (length(image_url) <= 2000 AND (image_url = '' OR image_url ~ '^https://[^[:space:]]+$'));
NOTIFY pgrst, 'reload schema';
COMMIT;
