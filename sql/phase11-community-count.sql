-- Phase 11: Community count.
BEGIN;
ALTER TABLE public.tbb_homepage_content
ADD COLUMN IF NOT EXISTS community_count integer
NOT NULL DEFAULT 1855 CHECK (community_count >= 0);
UPDATE public.tbb_homepage_content
SET community_count = 1855 WHERE id = 1;
NOTIFY pgrst, 'reload schema';
COMMIT;