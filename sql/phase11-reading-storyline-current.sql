-- Default for newly created settings. Existing Ask/Auto/Off values are retained.
BEGIN;
ALTER TABLE public.tbb_vanity_settings ALTER COLUMN reading_story_mode SET DEFAULT 'auto';

-- Return only the titles and authors of current reading records.
-- Explicit authorization is required because personal book records are private.
CREATE OR REPLACE FUNCTION public.tbb_profile_current_reads(target_user_id uuid)
RETURNS TABLE(book_title text,book_author text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  viewer uuid := auth.uid();
  p_profile text;
  p_bookshelf text;
  p_activity text;
BEGIN
  IF viewer IS NULL OR target_user_id IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tbb_memberships m WHERE m.user_id=viewer AND m.status='approved')
     OR NOT EXISTS (SELECT 1 FROM public.tbb_memberships m WHERE m.user_id=target_user_id AND m.status='approved') THEN RETURN; END IF;
  IF viewer IS DISTINCT FROM target_user_id THEN
    SELECT s.profile_visibility::text,s.bookshelf_visibility::text,s.activity_visibility::text
      INTO p_profile,p_bookshelf,p_activity
    FROM public.tbb_vanity_settings s WHERE s.user_id=target_user_id;
    IF NOT FOUND OR p_profile IS NULL OR p_bookshelf IS NULL OR p_activity IS NULL
      OR p_profile NOT IN ('members','friends') OR p_bookshelf NOT IN ('members','friends') OR p_activity NOT IN ('members','friends') THEN
      RETURN;
    END IF;
    IF public.tbb_can_view_profile_activity(target_user_id) IS DISTINCT FROM true THEN RETURN; END IF;
    IF 'friends' IN (p_profile,p_bookshelf,p_activity) AND NOT EXISTS(
      SELECT 1 FROM public.tbb_friendships f WHERE
        (f.user_a=viewer AND f.user_b=target_user_id) OR (f.user_b=viewer AND f.user_a=target_user_id)
    ) THEN RETURN; END IF;
  END IF;
  RETURN QUERY
  SELECT coalesce(p.title,c.title,b.title)::text,coalesce(p.author,c.author,b.author)::text
    FROM public.tbb_bookshelf_entries e
    LEFT JOIN public.tbb_books b ON b.id=e.book_id
    LEFT JOIN public.tbb_community_books c ON c.id=e.community_book_id
    LEFT JOIN public.tbb_personal_books p ON p.id=e.personal_book_id AND p.user_id=e.user_id
    WHERE e.user_id=target_user_id
      AND e.reading_status='currently_reading'
      AND coalesce(p.title,c.title,b.title) IS NOT NULL
      AND (viewer=target_user_id OR (
        (b.id IS NULL OR (NOT coalesce(b.is_archived,false) AND (public.tbb_vault_audio_is_admin() OR public.tbb_vault_audio_can_read_book(b.id::text))))
        AND (c.id IS NULL OR NOT coalesce(c.is_archived,false))
      ))
    ORDER BY e.started_at DESC NULLS LAST,e.created_at DESC,e.id
    LIMIT 50;
END;
$$;
REVOKE ALL ON FUNCTION public.tbb_profile_current_reads(uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_profile_current_reads(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
