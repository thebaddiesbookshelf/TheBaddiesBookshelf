-- Public status only. Existing account, catalog, progress and feature RLS remain unchanged.
BEGIN;
CREATE TABLE IF NOT EXISTS public.tbb_site_maintenance (
  id integer PRIMARY KEY CHECK (id=1),
  mode text NOT NULL DEFAULT 'live' CHECK (mode IN ('live','notice','limited')),
  message text NOT NULL DEFAULT 'We are behind the shelf making a little magic happen. Some features may be temporarily unavailable.' CHECK (char_length(message) BETWEEN 1 AND 500),
  expected_reopen_at timestamptz,
  blocked_features text[] NOT NULL DEFAULT '{}'::text[] CHECK (
    blocked_features <@ ARRAY['vault','bookshelf','activities','social','brl','discord']::text[] AND array_position(blocked_features,NULL) IS NULL
  ),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.tbb_site_maintenance(id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.tbb_site_maintenance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_site_maintenance FROM public,anon,authenticated;
GRANT SELECT ON public.tbb_site_maintenance TO anon,authenticated;
DROP POLICY IF EXISTS "TBB public maintenance status" ON public.tbb_site_maintenance;
CREATE POLICY "TBB public maintenance status" ON public.tbb_site_maintenance FOR SELECT TO anon,authenticated USING (id=1);

CREATE OR REPLACE FUNCTION public.tbb_admin_save_maintenance(p_mode text,p_message text,p_expected_reopen_at timestamptz,p_blocked_features text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR NOT EXISTS(SELECT 1 FROM public.tbb_memberships WHERE user_id=auth.uid() AND status='approved')
     OR NOT EXISTS(SELECT 1 FROM public.tbb_user_roles WHERE user_id=auth.uid() AND role='admin') THEN
    RAISE EXCEPTION 'Approved administrator required.';
  END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('live','notice','limited') THEN RAISE EXCEPTION 'Invalid maintenance mode.'; END IF;
  IF p_message IS NULL OR char_length(btrim(p_message)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Enter a message of 1–500 characters.'; END IF;
  IF p_blocked_features IS NULL OR NOT(p_blocked_features <@ ARRAY['vault','bookshelf','activities','social','brl','discord']::text[]) OR array_position(p_blocked_features,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Invalid feature selection.'; END IF;
  IF p_mode='limited' AND cardinality(p_blocked_features)=0 THEN RAISE EXCEPTION 'Choose at least one unavailable feature.'; END IF;
  UPDATE public.tbb_site_maintenance
  SET mode=p_mode,message=btrim(p_message),expected_reopen_at=p_expected_reopen_at,
      blocked_features=p_blocked_features,updated_at=now() WHERE id=1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Maintenance settings are missing.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.tbb_admin_save_maintenance(text,text,timestamptz,text[]) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_admin_save_maintenance(text,text,timestamptz,text[]) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
