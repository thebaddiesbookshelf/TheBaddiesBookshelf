-- Add direct authorized audio URLs and optional external listening pages.
-- No existing books, files, policies or playback records are replaced.
BEGIN;
ALTER TABLE public.tbb_vault_audio_tracks
  ADD COLUMN IF NOT EXISTS external_url text,
  ALTER COLUMN storage_path DROP NOT NULL,
  ALTER COLUMN content_type DROP NOT NULL,
  ALTER COLUMN byte_size DROP NOT NULL;
ALTER TABLE public.tbb_vault_audio_tracks
  DROP CONSTRAINT IF EXISTS tbb_audio_exactly_one_source;
ALTER TABLE public.tbb_vault_audio_tracks
  ADD CONSTRAINT tbb_audio_exactly_one_source CHECK (
    (external_url IS NULL AND storage_path IS NOT NULL AND content_type IS NOT NULL AND byte_size IS NOT NULL)
    OR (storage_path IS NULL AND content_type IS NULL AND byte_size IS NULL AND external_url IS NOT NULL
      AND char_length(external_url) BETWEEN 9 AND 2048 AND external_url ~ '^https://[^[:space:]/?#@]+([/?#]|$)')
  );
GRANT INSERT (external_url) ON public.tbb_vault_audio_tracks TO authenticated;

DO $$
DECLARE book_id_type text;
BEGIN
  SELECT pg_catalog.format_type(a.atttypid,a.atttypmod) INTO book_id_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid='public.tbb_books'::regclass AND a.attname='id' AND a.attnum>0 AND NOT a.attisdropped;
  IF book_id_type IS NULL THEN RAISE EXCEPTION 'Missing book ID type'; END IF;
  IF to_regclass('public.tbb_vault_audio_redirects') IS NULL THEN
    EXECUTE format($create$
      CREATE TABLE public.tbb_vault_audio_redirects (
        book_id %s PRIMARY KEY REFERENCES public.tbb_books(id) ON DELETE CASCADE,
        listening_url text NOT NULL CHECK (char_length(listening_url) BETWEEN 9 AND 2048 AND listening_url ~ '^https://[^[:space:]/?#@]+([/?#]|$)')
      )
    $create$,book_id_type);
  END IF;
END $$;
ALTER TABLE public.tbb_vault_audio_redirects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_vault_audio_redirects FROM public,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.tbb_vault_audio_redirects TO authenticated;
DROP POLICY IF EXISTS "TBB audio redirect read" ON public.tbb_vault_audio_redirects;
CREATE POLICY "TBB audio redirect read" ON public.tbb_vault_audio_redirects FOR SELECT TO authenticated
USING (public.tbb_vault_audio_is_admin() OR public.tbb_vault_audio_can_read_book(book_id::text));
DROP POLICY IF EXISTS "TBB audio redirect admin" ON public.tbb_vault_audio_redirects;
CREATE POLICY "TBB audio redirect admin" ON public.tbb_vault_audio_redirects FOR ALL TO authenticated
USING (public.tbb_vault_audio_is_admin()) WITH CHECK (public.tbb_vault_audio_is_admin());
NOTIFY pgrst, 'reload schema';
COMMIT;
