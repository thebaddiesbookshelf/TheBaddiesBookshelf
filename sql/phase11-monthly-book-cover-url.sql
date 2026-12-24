-- Previously applied: Book of the Month cover URL support.
BEGIN;

ALTER TABLE public.tbb_monthly_books
ADD COLUMN IF NOT EXISTS cover_url text NOT NULL DEFAULT ''
CHECK (cover_url = '' OR cover_url ~ '^https://');

CREATE OR REPLACE FUNCTION public.tbb_publish_monthly_book(
    p_month date, p_publish boolean
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.tbb_team_is_admin() THEN
        RAISE EXCEPTION 'Administrator access required.';
    END IF;

    LOCK TABLE public.tbb_monthly_books IN SHARE ROW EXCLUSIVE MODE;

    IF NOT EXISTS (
        SELECT 1 FROM public.tbb_monthly_books WHERE month_start = p_month
    ) THEN
        RAISE EXCEPTION 'Save the monthly book first.';
    END IF;

    IF p_publish THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.tbb_monthly_books
            WHERE month_start = p_month
            AND length(btrim(title)) > 0
            AND length(btrim(author)) > 0
            AND (cover_path IS NOT NULL OR length(btrim(cover_url)) > 0)
        ) THEN
            RAISE EXCEPTION 'Title, author and book cover required.';
        END IF;

        UPDATE public.tbb_monthly_books
        SET published = false WHERE published = true;
    END IF;

    UPDATE public.tbb_monthly_books
    SET published = p_publish, updated_at = now()
    WHERE month_start = p_month;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;