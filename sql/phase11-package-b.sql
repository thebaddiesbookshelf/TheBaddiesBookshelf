-- Phase 11: Book Fairy wallet snapshots. Existing records are retained.
BEGIN;
ALTER TABLE public.tbb_discord_wallet
  ADD COLUMN IF NOT EXISTS discord_id text,
  ADD COLUMN IF NOT EXISTS source_updated_at timestamptz;

CREATE OR REPLACE FUNCTION public.tbb_ingest_discord_wallet(
  p_discord_id text, p_bookmarks bigint, p_charms bigint,
  p_trinkets bigint, p_source_updated_at timestamptz
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE target uuid;
BEGIN
  IF p_discord_id IS NULL OR p_discord_id !~ '^[0-9]{17,20}$'
    OR p_bookmarks IS NULL OR p_bookmarks NOT BETWEEN 0 AND 9007199254740991
    OR p_charms IS NULL OR p_charms NOT BETWEEN 0 AND 9007199254740991
    OR p_trinkets IS NULL OR p_trinkets NOT BETWEEN 0 AND 9007199254740991
    OR p_source_updated_at IS NULL OR NOT isfinite(p_source_updated_at)
    OR p_source_updated_at > clock_timestamp() + interval '5 minutes' THEN
    RAISE EXCEPTION 'Invalid wallet snapshot';
  END IF;

  SELECT i.user_id INTO target
  FROM auth.identities i
  JOIN public.tbb_memberships m ON m.user_id = i.user_id
  WHERE i.provider = 'discord' AND i.provider_id = p_discord_id
    AND m.status = 'approved';
  IF NOT FOUND THEN RETURN 'unlinked'; END IF;

  INSERT INTO public.tbb_discord_wallet AS w
    (user_id,discord_id,bookmarks,charms,trinkets,source_updated_at,synced_at)
  VALUES (target,p_discord_id,p_bookmarks,p_charms,p_trinkets,p_source_updated_at,clock_timestamp())
  ON CONFLICT (user_id) DO UPDATE SET
    discord_id = EXCLUDED.discord_id,
    bookmarks = EXCLUDED.bookmarks,
    charms = EXCLUDED.charms,
    trinkets = EXCLUDED.trinkets,
    source_updated_at = EXCLUDED.source_updated_at,
    synced_at = EXCLUDED.synced_at
  WHERE w.discord_id IS DISTINCT FROM EXCLUDED.discord_id
     OR w.source_updated_at IS NULL
     OR w.source_updated_at < EXCLUDED.source_updated_at;
  IF FOUND THEN RETURN 'accepted'; END IF;
  RETURN 'stale';
END;
$fn$;
REVOKE ALL ON FUNCTION public.tbb_ingest_discord_wallet(text,bigint,bigint,bigint,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_ingest_discord_wallet(text,bigint,bigint,bigint,timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.tbb_read_discord_wallet()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE account uuid := auth.uid(); linked boolean; snapshot jsonb;
BEGIN
  IF account IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.tbb_memberships m WHERE m.user_id = account AND m.status = 'approved'
  ) THEN RAISE EXCEPTION 'Approved membership required'; END IF;
  SELECT EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = account AND i.provider = 'discord') INTO linked;
  SELECT jsonb_build_object('bookmarks',w.bookmarks,'charms',w.charms,'trinkets',w.trinkets,
    'synced_at',w.synced_at,'source_updated_at',w.source_updated_at)
  INTO snapshot FROM public.tbb_discord_wallet w
  WHERE w.user_id = account AND w.source_updated_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM auth.identities i WHERE i.user_id = account AND i.provider = 'discord' AND i.provider_id = w.discord_id
  );
  RETURN jsonb_build_object('linked',linked,'wallet',snapshot);
END;
$fn$;
REVOKE ALL ON FUNCTION public.tbb_read_discord_wallet() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_read_discord_wallet() TO authenticated;

CREATE OR REPLACE FUNCTION public.tbb_reward_sync_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE linked bigint; synced bigint; latest timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT public.tbb_p7_admin() THEN RAISE EXCEPTION 'Approved admin required'; END IF;
  SELECT count(DISTINCT i.user_id) INTO linked FROM auth.identities i
  JOIN public.tbb_memberships m ON m.user_id = i.user_id
  WHERE i.provider = 'discord' AND m.status = 'approved';
  SELECT count(*),max(w.synced_at) INTO synced,latest
  FROM public.tbb_discord_wallet w
  JOIN public.tbb_memberships m ON m.user_id = w.user_id AND m.status = 'approved'
  WHERE w.source_updated_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM auth.identities i WHERE i.user_id = w.user_id AND i.provider = 'discord' AND i.provider_id = w.discord_id
  );
  RETURN jsonb_build_object('linked',linked,'synced',synced,'last_received',latest);
END;
$fn$;
REVOKE ALL ON FUNCTION public.tbb_reward_sync_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_reward_sync_status() TO authenticated;

-- Gate legacy direct wallet access as well; do not expose a previous Discord identity's balance.
CREATE OR REPLACE FUNCTION public.tbb_wallet_identity_matches(p_discord_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  SELECT EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = auth.uid()
    AND i.provider = 'discord' AND i.provider_id = p_discord_id);
$fn$;
REVOKE ALL ON FUNCTION public.tbb_wallet_identity_matches(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_wallet_identity_matches(text) TO authenticated;
DROP POLICY IF EXISTS tbb_wallet_verified_identity ON public.tbb_discord_wallet;
CREATE POLICY tbb_wallet_verified_identity ON public.tbb_discord_wallet AS RESTRICTIVE
  FOR SELECT TO authenticated USING (user_id = auth.uid() AND source_updated_at IS NOT NULL
    AND public.tbb_wallet_identity_matches(discord_id));
-- Existing wallet policy remains in force. No wallet writes from client roles.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.tbb_discord_wallet FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tbb_signal_wallet_refresh()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  INSERT INTO public.tbb_bell_refresh_signals(topic,changed_at)
  VALUES (NEW.user_id::text,clock_timestamp())
  ON CONFLICT (topic) DO UPDATE SET changed_at = EXCLUDED.changed_at;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Wallet refresh signal unavailable: %', SQLSTATE;
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.tbb_signal_wallet_refresh() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS tbb_wallet_refresh_signal ON public.tbb_discord_wallet;
CREATE TRIGGER tbb_wallet_refresh_signal AFTER INSERT OR UPDATE ON public.tbb_discord_wallet
FOR EACH ROW EXECUTE FUNCTION public.tbb_signal_wallet_refresh();
NOTIFY pgrst, 'reload schema';
COMMIT;

-- The Archivist: independent, private, per-member badge snapshots.
-- Leaves the economy wallet, role grants and legacy public badge catalog intact.
BEGIN;
CREATE TABLE IF NOT EXISTS public.tbb_archivist_wallets (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  discord_id text NOT NULL CHECK (discord_id ~ '^[0-9]{17,20}$'),
  badges jsonb NOT NULL CHECK (jsonb_typeof(badges) = 'array'),
  source_updated_at timestamptz NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.tbb_archivist_wallets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_archivist_wallets FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tbb_ingest_archivist_wallet(
  p_discord_id text, p_badges jsonb, p_source_updated_at timestamptz
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE target uuid; b jsonb;
BEGIN
  IF p_discord_id IS NULL OR p_discord_id !~ '^[0-9]{17,20}$'
     OR p_badges IS NULL OR jsonb_typeof(p_badges) <> 'array'
     OR p_source_updated_at IS NULL OR NOT isfinite(p_source_updated_at)
     OR p_source_updated_at > clock_timestamp()+interval '5 minutes' THEN
    RAISE EXCEPTION 'Invalid archive snapshot';
  END IF;
  IF jsonb_array_length(p_badges) > 500 OR octet_length(p_badges::text) > 524288 THEN
    RAISE EXCEPTION 'Archive snapshot too large';
  END IF;
  FOR b IN SELECT value FROM jsonb_array_elements(p_badges) LOOP
    IF jsonb_typeof(b) <> 'object'
       OR coalesce(jsonb_typeof(b->'id'),'') <> 'string'
       OR length(b->>'id') NOT BETWEEN 1 AND 160
       OR coalesce(jsonb_typeof(b->'name'),'') <> 'string'
       OR length(btrim(b->>'name')) NOT BETWEEN 1 AND 160
       OR (b ? 'description' AND (jsonb_typeof(b->'description') NOT IN ('string','null') OR length(b->>'description') > 1000))
       OR (b ? 'image_url' AND (jsonb_typeof(b->'image_url') NOT IN ('string','null') OR (b->>'image_url' IS NOT NULL AND (b->>'image_url' !~ '^https://' OR length(b->>'image_url') > 2048))))
       OR (b ? 'earned_at' AND (jsonb_typeof(b->'earned_at') NOT IN ('string','null') OR length(b->>'earned_at') > 50))
       OR EXISTS (SELECT 1 FROM jsonb_object_keys(b) k WHERE k NOT IN ('id','name','description','image_url','earned_at')) THEN
      RAISE EXCEPTION 'Invalid badge';
    END IF;
  END LOOP;
  IF (SELECT count(DISTINCT v->>'id') FROM jsonb_array_elements(p_badges) v) <> jsonb_array_length(p_badges)
    THEN RAISE EXCEPTION 'Duplicate badge award identifiers'; END IF;
  SELECT i.user_id INTO target FROM auth.identities i
  JOIN public.tbb_memberships m ON m.user_id=i.user_id AND m.status='approved'
  WHERE i.provider='discord' AND i.provider_id=p_discord_id;
  IF NOT FOUND THEN RETURN 'unlinked'; END IF;

  INSERT INTO public.tbb_archivist_wallets AS w(user_id,discord_id,badges,source_updated_at,synced_at)
    VALUES(target,p_discord_id,p_badges,p_source_updated_at,clock_timestamp())
  ON CONFLICT(user_id) DO UPDATE SET discord_id=EXCLUDED.discord_id,badges=EXCLUDED.badges,
    source_updated_at=EXCLUDED.source_updated_at,synced_at=EXCLUDED.synced_at
  WHERE w.discord_id IS DISTINCT FROM EXCLUDED.discord_id OR w.source_updated_at < EXCLUDED.source_updated_at;
  IF FOUND THEN RETURN 'accepted'; END IF;
  RETURN 'stale';
END;
$fn$;
REVOKE ALL ON FUNCTION public.tbb_ingest_archivist_wallet(text,jsonb,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_ingest_archivist_wallet(text,jsonb,timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.tbb_read_archivist_wallet()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE account uuid:=auth.uid(); linked boolean; snapshot jsonb;
BEGIN
  IF account IS NULL OR NOT EXISTS(SELECT 1 FROM public.tbb_memberships m WHERE m.user_id=account AND m.status='approved')
    THEN RAISE EXCEPTION 'Approved membership required'; END IF;
  SELECT EXISTS(SELECT 1 FROM auth.identities i WHERE i.user_id=account AND i.provider='discord') INTO linked;
  SELECT jsonb_build_object('badges',w.badges,'synced_at',w.synced_at) INTO snapshot
  FROM public.tbb_archivist_wallets w WHERE w.user_id=account AND EXISTS(
    SELECT 1 FROM auth.identities i WHERE i.user_id=account AND i.provider='discord' AND i.provider_id=w.discord_id);
  RETURN jsonb_build_object('linked',linked,'archive',snapshot);
END;
$fn$;
REVOKE ALL ON FUNCTION public.tbb_read_archivist_wallet() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_read_archivist_wallet() TO authenticated;

CREATE OR REPLACE FUNCTION public.tbb_archivist_sync_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE synced bigint; latest timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT public.tbb_p7_admin() THEN RAISE EXCEPTION 'Approved admin required'; END IF;
  SELECT count(*),max(w.synced_at) INTO synced,latest FROM public.tbb_archivist_wallets w
  JOIN public.tbb_memberships m ON m.user_id=w.user_id AND m.status='approved'
  WHERE EXISTS(SELECT 1 FROM auth.identities i WHERE i.user_id=w.user_id AND i.provider='discord' AND i.provider_id=w.discord_id);
  RETURN jsonb_build_object('synced',synced,'last_received',latest);
END;
$fn$;
REVOKE ALL ON FUNCTION public.tbb_archivist_sync_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_archivist_sync_status() TO authenticated;

-- Shared private invalidation signal (no personal badge details published).
DROP TRIGGER IF EXISTS tbb_archivist_refresh_signal ON public.tbb_archivist_wallets;
CREATE TRIGGER tbb_archivist_refresh_signal AFTER INSERT OR UPDATE ON public.tbb_archivist_wallets
FOR EACH ROW EXECUTE FUNCTION public.tbb_signal_wallet_refresh();
NOTIFY pgrst, 'reload schema';
COMMIT;

-- Package B: admin-only connection health; the existing wallets remain untouched.
BEGIN;
CREATE TABLE IF NOT EXISTS public.tbb_bot_sync_health (
  bot text PRIMARY KEY CHECK(bot IN ('fairy','archivist')),
  mode text NOT NULL CHECK(mode IN ('pilot','live')),
  state text NOT NULL CHECK(state IN ('ok','degraded')),
  last_contact timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_success timestamptz,
  delivered integer NOT NULL DEFAULT 0 CHECK(delivered BETWEEN 0 AND 1000000),
  unlinked integer NOT NULL DEFAULT 0 CHECK(unlinked BETWEEN 0 AND 1000000),
  unchanged integer NOT NULL DEFAULT 0 CHECK(unchanged BETWEEN 0 AND 1000000),
  failed integer NOT NULL DEFAULT 0 CHECK(failed BETWEEN 0 AND 1000000)
);
ALTER TABLE public.tbb_bot_sync_health ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_bot_sync_health FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.tbb_bot_record_heartbeat(
 p_bot text,p_mode text,p_state text,p_delivered integer,p_unlinked integer,p_unchanged integer,p_failed integer
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 INSERT INTO public.tbb_bot_sync_health AS h(bot,mode,state,last_contact,last_success,delivered,unlinked,unchanged,failed)
 VALUES(p_bot,p_mode,p_state,clock_timestamp(),CASE WHEN p_state='ok' THEN clock_timestamp() ELSE NULL END,p_delivered,p_unlinked,p_unchanged,p_failed)
 ON CONFLICT(bot) DO UPDATE SET mode=EXCLUDED.mode,state=EXCLUDED.state,last_contact=EXCLUDED.last_contact,
 last_success=COALESCE(EXCLUDED.last_success,h.last_success),delivered=EXCLUDED.delivered,unlinked=EXCLUDED.unlinked,
 unchanged=EXCLUDED.unchanged,failed=EXCLUDED.failed;
 RETURN 'accepted';
END;
$fn$;
REVOKE ALL ON FUNCTION public.tbb_bot_record_heartbeat(text,text,text,integer,integer,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_bot_record_heartbeat(text,text,text,integer,integer,integer,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.tbb_reward_sync_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE linked bigint; synced bigint; latest timestamptz; health jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.tbb_p7_admin() THEN RAISE EXCEPTION 'Approved admin required'; END IF;
 SELECT count(DISTINCT i.user_id) INTO linked FROM auth.identities i JOIN public.tbb_memberships m ON m.user_id=i.user_id
 WHERE i.provider='discord' AND m.status='approved';
 SELECT count(*),max(w.synced_at) INTO synced,latest FROM public.tbb_discord_wallet w
 JOIN public.tbb_memberships m ON m.user_id=w.user_id AND m.status='approved'
 WHERE w.source_updated_at IS NOT NULL AND EXISTS(SELECT 1 FROM auth.identities i WHERE i.user_id=w.user_id AND i.provider='discord' AND i.provider_id=w.discord_id);
 SELECT to_jsonb(h)-'bot' INTO health FROM public.tbb_bot_sync_health h WHERE h.bot='fairy';
 RETURN jsonb_build_object('linked',linked,'synced',synced,'last_received',latest,'connection',health);
END;
$fn$;
CREATE OR REPLACE FUNCTION public.tbb_archivist_sync_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE linked bigint; synced bigint; latest timestamptz; health jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.tbb_p7_admin() THEN RAISE EXCEPTION 'Approved admin required'; END IF;
 SELECT count(DISTINCT i.user_id) INTO linked FROM auth.identities i JOIN public.tbb_memberships m ON m.user_id=i.user_id
 WHERE i.provider='discord' AND m.status='approved';
 SELECT count(*),max(w.synced_at) INTO synced,latest FROM public.tbb_archivist_wallets w
 JOIN public.tbb_memberships m ON m.user_id=w.user_id AND m.status='approved'
 WHERE EXISTS(SELECT 1 FROM auth.identities i WHERE i.user_id=w.user_id AND i.provider='discord' AND i.provider_id=w.discord_id);
 SELECT to_jsonb(h)-'bot' INTO health FROM public.tbb_bot_sync_health h WHERE h.bot='archivist';
 RETURN jsonb_build_object('linked',linked,'synced',synced,'last_received',latest,'connection',health);
END;
$fn$;
REVOKE ALL ON FUNCTION public.tbb_reward_sync_status(),public.tbb_archivist_sync_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_reward_sync_status(),public.tbb_archivist_sync_status() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
