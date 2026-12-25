-- Add the Discord message identifier only; do not modify existing announcements or RLS.
-- This replaces the previously deferred Phase 09G identifier migration.
BEGIN;
DO $$
BEGIN
  IF to_regclass('public.tbb_post_announcements') IS NULL THEN
    RAISE EXCEPTION 'Baddie Post announcements table is missing; stop.';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema='public' AND table_name='tbb_post_announcements'
      AND column_name IN ('id','title','body','status','is_pinned','created_by','published_at','created_at')) <> 8 THEN
    RAISE EXCEPTION 'Baddie Post schema differs from the inspected frontend; stop and inspect before importing.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='tbb_post_announcements'
      AND column_name='created_by' AND data_type='uuid') THEN
    RAISE EXCEPTION 'Expected created_by UUID; stop.';
  END IF;
END $$;
ALTER TABLE public.tbb_post_announcements
  ADD COLUMN IF NOT EXISTS discord_message_id text;
CREATE UNIQUE INDEX IF NOT EXISTS tbb_post_announcements_discord_message_id_uidx
  ON public.tbb_post_announcements(discord_message_id);
NOTIFY pgrst, 'reload schema';
COMMIT;
