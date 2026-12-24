-- Book of the Month Studio migration. Already applied on December 24, 2026.
-- Keep for reproducibility; do not rerun against the live database.
BEGIN;
CREATE TABLE public.tbb_monthly_books (
    month_start date PRIMARY KEY,
    title text NOT NULL DEFAULT '',
    author text NOT NULL DEFAULT '',
    genre text NOT NULL DEFAULT '',
    synopsis text NOT NULL DEFAULT '',
    cover_path text,
    reading_start date,
    reading_end date,
    discussion_date date,
    fable_url text NOT NULL DEFAULT '',
    published boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (extract(day FROM month_start) = 1),
    CHECK (reading_start IS NULL OR reading_end IS NULL OR reading_end >= reading_start),
    CHECK (fable_url = '' OR fable_url ~ '^https://')
);
CREATE UNIQUE INDEX tbb_one_published_monthly_book
ON public.tbb_monthly_books (published) WHERE published = true;
ALTER TABLE public.tbb_monthly_books ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_monthly_books FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tbb_monthly_books TO anon, authenticated;
GRANT INSERT, UPDATE ON public.tbb_monthly_books TO authenticated;
CREATE POLICY "monthly book public read" ON public.tbb_monthly_books
FOR SELECT TO anon, authenticated USING (published = true);
CREATE POLICY "monthly book admin reads" ON public.tbb_monthly_books
FOR SELECT TO authenticated USING (public.tbb_team_is_admin());
CREATE POLICY "monthly book admin creates" ON public.tbb_monthly_books
FOR INSERT TO authenticated WITH CHECK (public.tbb_team_is_admin());
CREATE POLICY "monthly book admin updates" ON public.tbb_monthly_books
FOR UPDATE TO authenticated USING (public.tbb_team_is_admin()) WITH CHECK (public.tbb_team_is_admin());
CREATE OR REPLACE FUNCTION public.tbb_publish_monthly_book(p_month date,p_publish boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.tbb_team_is_admin() THEN RAISE EXCEPTION 'Administrator access required.'; END IF;
    LOCK TABLE public.tbb_monthly_books IN SHARE ROW EXCLUSIVE MODE;
    IF NOT EXISTS (SELECT 1 FROM public.tbb_monthly_books WHERE month_start = p_month) THEN
        RAISE EXCEPTION 'Save the monthly book first.';
    END IF;
    IF p_publish THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.tbb_monthly_books WHERE month_start = p_month
            AND length(btrim(title)) > 0 AND length(btrim(author)) > 0 AND cover_path IS NOT NULL
        ) THEN RAISE EXCEPTION 'Title, author and book cover required.'; END IF;
        UPDATE public.tbb_monthly_books SET published = false WHERE published = true;
    END IF;
    UPDATE public.tbb_monthly_books SET published = p_publish, updated_at = now() WHERE month_start = p_month;
END;
$$;
REVOKE ALL ON FUNCTION public.tbb_publish_monthly_book(date,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_publish_monthly_book(date,boolean) TO authenticated;
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('tbb-monthly-book-covers','tbb-monthly-book-covers',false,10485760,ARRAY['image/png','image/jpeg','image/webp']);
CREATE POLICY "monthly book published cover" ON storage.objects FOR SELECT TO anon, authenticated
USING (bucket_id = 'tbb-monthly-book-covers' AND EXISTS (
 SELECT 1 FROM public.tbb_monthly_books b WHERE b.cover_path = storage.objects.name AND b.published = true
));
CREATE POLICY "monthly book admin cover access" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'tbb-monthly-book-covers' AND public.tbb_team_is_admin());
CREATE POLICY "monthly book admin cover upload" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'tbb-monthly-book-covers' AND public.tbb_team_is_admin());
NOTIFY pgrst, 'reload schema';
COMMIT;
