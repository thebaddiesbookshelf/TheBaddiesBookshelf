-- Monthly themes only. No existing activity, entry, score or homepage rows are changed.
BEGIN;
CREATE TABLE IF NOT EXISTS public.tbb_monthly_activity_themes (
  theme_month date PRIMARY KEY CHECK (extract(day from theme_month) = 1),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 800),
  palette text NOT NULL DEFAULT 'pink-gold' CHECK (palette IN ('pink-gold','celestial','rose','blue','mint','peach')),
  published boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tbb_monthly_activity_themes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_monthly_activity_themes FROM public, anon, authenticated;
GRANT SELECT ON public.tbb_monthly_activity_themes TO anon, authenticated;
GRANT INSERT, UPDATE ON public.tbb_monthly_activity_themes TO authenticated;
DROP POLICY IF EXISTS monthly_theme_public_read ON public.tbb_monthly_activity_themes;
CREATE POLICY monthly_theme_public_read ON public.tbb_monthly_activity_themes
  FOR SELECT TO anon, authenticated USING (
    published AND theme_month <= date_trunc('month', now() AT TIME ZONE 'America/Chicago')::date
  );
DROP POLICY IF EXISTS monthly_theme_admin_read ON public.tbb_monthly_activity_themes;
CREATE POLICY monthly_theme_admin_read ON public.tbb_monthly_activity_themes
  FOR SELECT TO authenticated USING (public.tbb_team_is_admin());
DROP POLICY IF EXISTS monthly_theme_admin_insert ON public.tbb_monthly_activity_themes;
CREATE POLICY monthly_theme_admin_insert ON public.tbb_monthly_activity_themes
  FOR INSERT TO authenticated WITH CHECK (public.tbb_team_is_admin());
DROP POLICY IF EXISTS monthly_theme_admin_update ON public.tbb_monthly_activity_themes;
CREATE POLICY monthly_theme_admin_update ON public.tbb_monthly_activity_themes
  FOR UPDATE TO authenticated USING (public.tbb_team_is_admin()) WITH CHECK (public.tbb_team_is_admin());
-- Preserve any existing schedule entries on reruns.
INSERT INTO public.tbb_monthly_activity_themes (theme_month,title,palette,published)
VALUES ('2027-01-01','Once Upon a New Year','pink-gold',true),
       ('2027-02-01','Written in the Stars','celestial',false)
ON CONFLICT (theme_month) DO NOTHING;
NOTIFY pgrst, 'reload schema';
COMMIT;
