-- Phase 11: account-level consent for future reading activity posts.
-- Existing prompt behavior stays the default; no past books or posts are touched.
BEGIN;
ALTER TABLE public.tbb_vanity_settings
  ADD COLUMN reading_story_mode text NOT NULL DEFAULT 'ask'
  CHECK (reading_story_mode IN ('ask','auto','off'));
GRANT SELECT (reading_story_mode), UPDATE (reading_story_mode)
  ON public.tbb_vanity_settings TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
