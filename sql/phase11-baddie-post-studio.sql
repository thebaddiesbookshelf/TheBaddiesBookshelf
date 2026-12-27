-- Install via the TBB Supabase SQL Editor as project owner.
-- Drafts and existing announcements are retained; schedule remains draft until due.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.tbb_post_announcements'::regclass AND relrowsecurity) THEN
    RAISE EXCEPTION 'Announcements must already have row-level security';
  END IF;
END $$;
ALTER TABLE public.tbb_post_announcements
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz,
  ADD COLUMN IF NOT EXISTS body_format text NOT NULL DEFAULT 'plain',
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS image_path text;
DO $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='tbb_post_studio_fields' AND conrelid='public.tbb_post_announcements'::regclass) THEN
    ALTER TABLE public.tbb_post_announcements ADD CONSTRAINT tbb_post_studio_fields CHECK (
      body_format IN ('plain','markdown')
      AND (scheduled_at IS NULL OR (status='draft' AND isfinite(scheduled_at)))
      AND (image_url IS NULL OR (image_url ~ '^https://' AND length(image_url)<=2048))
      AND (image_path IS NULL OR image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg|webp|gif)$')
      AND (image_url IS NULL OR image_path IS NULL)
    );
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS tbb_post_scheduled_idx ON public.tbb_post_announcements(scheduled_at)
  WHERE status='draft' AND scheduled_at IS NOT NULL;

-- One transaction promotes eligible drafts. Existing bell trigger observes published state.
CREATE OR REPLACE FUNCTION public.tbb_publish_scheduled_announcements()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE affected integer;
BEGIN
  UPDATE public.tbb_post_announcements
    SET status='published',published_at=clock_timestamp(),scheduled_at=NULL
    WHERE status='draft' AND scheduled_at IS NOT NULL AND scheduled_at<=clock_timestamp();
  GET DIAGNOSTICS affected=ROW_COUNT;
  RETURN affected;
END;
$$;
REVOKE ALL ON FUNCTION public.tbb_publish_scheduled_announcements() FROM PUBLIC,anon,authenticated;
-- Named job is idempotently updated by cron.schedule. No other jobs are changed.
SELECT cron.schedule('tbb-baddie-post-publish','* * * * *',
  'SELECT public.tbb_publish_scheduled_announcements();');

-- Permanent deletion limited to existing Baddie Post administrators.
GRANT DELETE ON public.tbb_post_announcements TO authenticated;
DROP POLICY IF EXISTS tbb_post_studio_admin_delete ON public.tbb_post_announcements;
CREATE POLICY tbb_post_studio_admin_delete ON public.tbb_post_announcements FOR DELETE TO authenticated
  USING (public.tbb_post_is_admin());

DROP POLICY IF EXISTS tbb_post_studio_delete_guard ON public.tbb_post_announcements;
CREATE POLICY tbb_post_studio_delete_guard ON public.tbb_post_announcements AS RESTRICTIVE FOR DELETE TO authenticated
  USING(public.tbb_post_is_admin());
DROP POLICY IF EXISTS tbb_post_studio_read_guard ON public.tbb_post_announcements;
CREATE POLICY tbb_post_studio_read_guard ON public.tbb_post_announcements AS RESTRICTIVE FOR SELECT TO authenticated
  USING(public.tbb_post_is_admin() OR (status='published' AND public.tbb_p7_approved()));
DROP POLICY IF EXISTS tbb_post_studio_anon_guard ON public.tbb_post_announcements;
CREATE POLICY tbb_post_studio_anon_guard ON public.tbb_post_announcements AS RESTRICTIVE FOR SELECT TO anon USING(false);

-- Private announcement artwork, no public or anonymous access.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('tbb-post-artwork','tbb-post-artwork',false,10485760,ARRAY['image/png','image/jpeg','image/webp','image/gif'])
ON CONFLICT(id) DO NOTHING;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM storage.buckets WHERE id='tbb-post-artwork' AND public) THEN
    RAISE EXCEPTION 'Announcement artwork bucket must be private';
  END IF;
END $$;
DROP POLICY IF EXISTS tbb_post_artwork_read ON storage.objects;
CREATE POLICY tbb_post_artwork_read ON storage.objects FOR SELECT TO authenticated
  USING(bucket_id='tbb-post-artwork' AND (
    public.tbb_post_is_admin() OR
    (public.tbb_p7_approved() AND EXISTS(
      SELECT 1 FROM public.tbb_post_announcements a
      WHERE a.status='published' AND a.image_path=storage.objects.name
    ))
  ));
DROP POLICY IF EXISTS tbb_post_artwork_insert ON storage.objects;
CREATE POLICY tbb_post_artwork_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK(bucket_id='tbb-post-artwork' AND public.tbb_post_is_admin()
    AND (storage.foldername(name))[1]=auth.uid()::text);
DROP POLICY IF EXISTS tbb_post_artwork_delete ON storage.objects;
CREATE POLICY tbb_post_artwork_delete ON storage.objects FOR DELETE TO authenticated
  USING(bucket_id='tbb-post-artwork' AND public.tbb_post_is_admin()
    AND (storage.foldername(name))[1]=auth.uid()::text
    AND NOT EXISTS(SELECT 1 FROM public.tbb_post_announcements a WHERE a.image_path=storage.objects.name));
-- Keep unrelated buckets unaffected even if there are broad storage policies.
DROP POLICY IF EXISTS tbb_post_artwork_read_guard ON storage.objects;
CREATE POLICY tbb_post_artwork_read_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
  USING(bucket_id<>'tbb-post-artwork' OR public.tbb_post_is_admin() OR
    (public.tbb_p7_approved() AND EXISTS(SELECT 1 FROM public.tbb_post_announcements a WHERE a.status='published' AND a.image_path=storage.objects.name)));
DROP POLICY IF EXISTS tbb_post_artwork_insert_guard ON storage.objects;
CREATE POLICY tbb_post_artwork_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK(bucket_id<>'tbb-post-artwork' OR (public.tbb_post_is_admin() AND (storage.foldername(name))[1]=auth.uid()::text));
DROP POLICY IF EXISTS tbb_post_artwork_delete_guard ON storage.objects;
CREATE POLICY tbb_post_artwork_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
  USING(bucket_id<>'tbb-post-artwork' OR (public.tbb_post_is_admin() AND (storage.foldername(name))[1]=auth.uid()::text
    AND NOT EXISTS(SELECT 1 FROM public.tbb_post_announcements a WHERE a.image_path=storage.objects.name)));
DROP POLICY IF EXISTS tbb_post_artwork_update_guard ON storage.objects;
CREATE POLICY tbb_post_artwork_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
  USING(bucket_id<>'tbb-post-artwork') WITH CHECK(bucket_id<>'tbb-post-artwork');
DROP POLICY IF EXISTS tbb_post_artwork_anon_guard ON storage.objects;
CREATE POLICY tbb_post_artwork_anon_guard ON storage.objects AS RESTRICTIVE FOR ALL TO anon
  USING(bucket_id<>'tbb-post-artwork') WITH CHECK(bucket_id<>'tbb-post-artwork');
NOTIFY pgrst,'reload schema';
COMMIT;
