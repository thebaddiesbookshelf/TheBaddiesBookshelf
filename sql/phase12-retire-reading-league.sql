-- TBB: retire the former Reading League from public/member/admin app access.
-- Historical seasons, submissions, scores, and audit rows remain in the database.
-- This migration touches only public.tbb_brl_* relations/routines and the obsolete
-- maintenance feature selection. Other activities, role records, books and logs
-- are deliberately untouched. Safe to run again.
BEGIN;
DO $$
DECLARE x record; cols text;
BEGIN
  FOR x IN
    SELECT n.nspname,c.relname,c.oid,c.relkind
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND left(c.relname,length('tbb_brl_'))='tbb_brl_'
      AND c.relkind IN ('r','p','v','m','f','S')
  LOOP
    IF x.relkind='S' THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %I.%I FROM PUBLIC, anon, authenticated',x.nspname,x.relname);
    ELSE
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I.%I FROM PUBLIC, anon, authenticated',x.nspname,x.relname);
      -- Remove any explicit per-column grants, too.
      SELECT string_agg(quote_ident(a.attname),', ' ORDER BY a.attnum) INTO cols
      FROM pg_attribute a WHERE a.attrelid=x.oid AND a.attnum>0 AND NOT a.attisdropped;
      IF cols IS NOT NULL THEN
        EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON TABLE %I.%I FROM PUBLIC, anon, authenticated',cols,x.nspname,x.relname);
      END IF;
    END IF;
  END LOOP;
  FOR x IN
    SELECT n.nspname,p.proname,p.prokind,pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND left(p.proname,length('tbb_brl_'))='tbb_brl_'
      AND p.prokind IN ('f','p')
  LOOP
    EXECUTE format('REVOKE EXECUTE ON %s %I.%I(%s) FROM PUBLIC, anon, authenticated',
      CASE x.prokind WHEN 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END,x.nspname,x.proname,x.args);
  END LOOP;
END $$;

-- If only the retired feature was blocked, there are no active features left
-- to block. Preserve all other settings and clear just that obsolete selection.
UPDATE public.tbb_site_maintenance
SET blocked_features=array_remove(blocked_features,'brl'),
    mode=CASE WHEN mode='limited' AND cardinality(array_remove(blocked_features,'brl'))=0 THEN 'live' ELSE mode END,
    expected_reopen_at=CASE WHEN mode='limited' AND cardinality(array_remove(blocked_features,'brl'))=0 THEN NULL ELSE expected_reopen_at END,
    updated_at=now()
WHERE id=1 AND 'brl'=ANY(blocked_features);

-- Verify that even a cached old browser client cannot access retired endpoints.
DO $$
DECLARE exposed integer;
BEGIN
 SELECT count(*) INTO exposed
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND left(c.relname,length('tbb_brl_'))='tbb_brl_'
 AND c.relkind IN ('r','p','v','m','f')
 AND (has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
   OR has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
   OR has_any_column_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
   OR has_any_column_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,REFERENCES'));
 IF exposed<>0 THEN RAISE EXCEPTION 'Retired competition still has % exposed relation(s); review inherited grants. Changes rolled back.',exposed; END IF;
 SELECT count(*) INTO exposed
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND left(p.proname,length('tbb_brl_'))='tbb_brl_'
 AND p.prokind IN ('f','p')
 AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE'));
 IF exposed<>0 THEN RAISE EXCEPTION 'Retired competition still has % exposed routine(s); review inherited grants. Changes rolled back.',exposed; END IF;
END $$;

NOTIFY pgrst,'reload schema';
COMMIT;

SELECT true AS reading_league_retired,
 (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND left(c.relname,length('tbb_brl_'))='tbb_brl_' AND c.relkind IN ('r','p','v','m','f')) AS preserved_database_relations,
 (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND left(p.proname,length('tbb_brl_'))='tbb_brl_' AND p.prokind IN ('f','p')) AS retired_api_routines;
