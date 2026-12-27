-- Individual overrides extend the installed global launch control.
BEGIN;
CREATE TABLE IF NOT EXISTS public.tbb_activity_overrides(
 activity_key text PRIMARY KEY CHECK(activity_key ~ '^(annual|monthly|bimonthly|activity|legacy):[a-z0-9-]{1,80}$'),
 override text NOT NULL CHECK(override IN ('open','preview','closed'))
);
ALTER TABLE public.tbb_activity_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_activity_overrides FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.tbb_activity_overrides TO authenticated;
DROP POLICY IF EXISTS activity_override_admin ON public.tbb_activity_overrides;
CREATE POLICY activity_override_admin ON public.tbb_activity_overrides FOR ALL TO authenticated
 USING(public.tbb_p7_admin()) WITH CHECK(public.tbb_p7_admin());
CREATE OR REPLACE FUNCTION public.tbb_activity_launch_status() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE m text; core text; monthly text; extras jsonb;
BEGIN
 SELECT override INTO m FROM public.tbb_activity_launch WHERE id=1;
 IF m IS NULL THEN RAISE EXCEPTION 'Launch settings missing'; END IF;
 IF m='auto' THEN
   core:=CASE WHEN now() >= timestamptz '2027-01-01 00:00:00-06' THEN 'open'
              WHEN now() >= timestamptz '2026-12-30 00:00:00-06' THEN 'preview' ELSE 'closed' END;
   monthly:=CASE WHEN now() >= timestamptz '2027-01-01 00:00:00-06' THEN 'open' ELSE 'preview' END;
 ELSE core:=m; monthly:=m;
 END IF;
 SELECT COALESCE(jsonb_object_agg(activity_key,override),'{}'::jsonb) INTO extras FROM public.tbb_activity_overrides;
 RETURN jsonb_build_object('override',m,'annual',core,'bimonthly',core,'monthly',monthly,'individual',extras);
END $$;
CREATE OR REPLACE FUNCTION public.tbb_activity_effective_mode(p_group text,p_key text) RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN s->>'override'='auto' THEN COALESCE(s->'individual'->>p_key,s->>p_group,'closed') ELSE COALESCE(s->>p_group,'closed') END FROM (SELECT public.tbb_activity_launch_status() s) t;
$$;
REVOKE ALL ON FUNCTION public.tbb_activity_effective_mode(text,text) FROM PUBLIC,anon,authenticated;
-- Existing triggers keep their identities; update the guard to check the individual key.
CREATE OR REPLACE FUNCTION public.tbb_guard_activity_launch() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rowdata jsonb; olddata jsonb; grp text:=TG_ARGV[0]; applies boolean; k text; r jsonb;
BEGIN
 IF auth.uid() IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_OP<>'DELETE' THEN rowdata:=to_jsonb(NEW); END IF;
 IF TG_OP<>'INSERT' THEN olddata:=to_jsonb(OLD); END IF;
 FOREACH r IN ARRAY ARRAY[rowdata,olddata] LOOP
   IF r IS NULL THEN CONTINUE; END IF;
   applies:=true; k:=NULL;
   IF TG_ARGV[1]='edition' THEN applies:=COALESCE(r->>'edition','')='2027';
   ELSIF TG_ARGV[1]='month' THEN applies:=COALESCE(r->>'month','') LIKE '2027-%';
   ELSIF TG_ARGV[1]='legacy' THEN
      SELECT EXISTS(SELECT 1 FROM public.tbb_challenges c WHERE c.id::text=r->>'challenge_id'
        AND c.start_date>=date '2027-01-01' AND c.start_date<date '2028-01-01') INTO applies;
   END IF;
   CASE TG_TABLE_NAME
    WHEN 'tbb_annual_reads' THEN k:='annual:log';
    WHEN 'tbb_annual_entries' THEN k:='annual:'||(r->>'track');
    WHEN 'tbb_annual_enrollment' THEN k:='annual:'||(r->>'track');
    WHEN 'tbb_dreambooks' THEN k:='annual:dreambook';
    WHEN 'tbb_dreams' THEN k:='annual:dreambook';
    WHEN 'tbb_january_bingo_entries' THEN k:='monthly:bingo';
    WHEN 'tbb_alphabet_entries' THEN k:='monthly:alphabet';
    ELSE k:='legacy:'||(r->>'challenge_id');
   END CASE;
   IF applies AND public.tbb_activity_effective_mode(grp,k)<>'open' THEN
     RAISE EXCEPTION 'This activity is read-only or closed. Check Activity Hub.' USING ERRCODE='42501';
   END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
-- TBB Pocket Edition: opt-in device subscriptions and durable remote delivery.
-- No message text, announcement text, or sender identity is sent to push providers.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE SCHEMA IF NOT EXISTS vault;
CREATE EXTENSION IF NOT EXISTS supabase_vault WITH SCHEMA vault;
CREATE TABLE IF NOT EXISTS public.tbb_push_config(id smallint PRIMARY KEY CHECK(id=1),public_key text CHECK(public_key ~ '^[A-Za-z0-9_-]{87}$'));
INSERT INTO public.tbb_push_config(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS public.tbb_push_devices(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 endpoint text NOT NULL UNIQUE CHECK(length(endpoint) BETWEEN 20 AND 2048),
 p256dh text NOT NULL CHECK(p256dh ~ '^[A-Za-z0-9_-]{87}$'),
 auth_secret text NOT NULL CHECK(auth_secret ~ '^[A-Za-z0-9_-]{22}$'),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tbb_push_device_owner ON public.tbb_push_devices(user_id);
CREATE TABLE IF NOT EXISTS public.tbb_push_deliveries(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 device_id uuid NOT NULL REFERENCES public.tbb_push_devices(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('friend','mail','announcement','test')),
 event_key text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 next_attempt timestamptz NOT NULL DEFAULT now(),
 attempts integer NOT NULL DEFAULT 0,
 lease_until timestamptz,
 finished_at timestamptz,
 UNIQUE(device_id,event_key)
);
CREATE INDEX IF NOT EXISTS tbb_push_pending ON public.tbb_push_deliveries(next_attempt,id) WHERE finished_at IS NULL;
ALTER TABLE public.tbb_push_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tbb_push_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tbb_push_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_push_config,public.tbb_push_devices,public.tbb_push_deliveries FROM PUBLIC,anon,authenticated;
-- Approved members only. No direct table reads; RPCs return only their own device state.
CREATE OR REPLACE FUNCTION public.tbb_push_approved() RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.tbb_memberships WHERE user_id=auth.uid() AND status='approved')
$$;
CREATE OR REPLACE FUNCTION public.tbb_push_key() RETURNS text
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE k text;
BEGIN
 IF NOT public.tbb_push_approved() THEN RAISE EXCEPTION 'Approved membership required'; END IF;
 SELECT public_key INTO k FROM public.tbb_push_config WHERE id=1;RETURN k;
END $$;
-- Only standard browser push endpoints; no arbitrary outbound URLs or custom ports.
CREATE OR REPLACE FUNCTION public.tbb_push_endpoint_ok(p text) RETURNS boolean
 LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT COALESCE(length(p)<=2048 AND p ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[^[:space:]#]+$',false)
$$;
CREATE OR REPLACE FUNCTION public.tbb_push_register(p_endpoint text,p_p256dh text,p_auth text,p_public_key text) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE k text;
BEGIN
 IF NOT public.tbb_push_approved() THEN RAISE EXCEPTION 'Approved membership required'; END IF;
 SELECT public_key INTO k FROM public.tbb_push_config WHERE id=1;
 IF k IS NULL OR k IS DISTINCT FROM p_public_key THEN RAISE EXCEPTION 'Push is not configured or the key changed'; END IF;
 IF NOT public.tbb_push_endpoint_ok(p_endpoint) OR p_p256dh IS NULL OR p_p256dh !~ '^[A-Za-z0-9_-]{87}$' OR p_auth IS NULL OR p_auth !~ '^[A-Za-z0-9_-]{22}$' THEN RAISE EXCEPTION 'Unsupported browser subscription'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('tbb_push_user:'||auth.uid()::text));
 PERFORM pg_advisory_xact_lock(hashtext('tbb_push_endpoint:'||p_endpoint));
 IF (SELECT count(*) FROM public.tbb_push_devices WHERE user_id=auth.uid() AND endpoint<>p_endpoint)>=12 THEN RAISE EXCEPTION 'Device limit reached'; END IF;
 -- A browser reused by a different signed-in member must not receive the old member's queued notifications.
 DELETE FROM public.tbb_push_devices WHERE endpoint=p_endpoint AND user_id<>auth.uid();
 INSERT INTO public.tbb_push_devices(user_id,endpoint,p256dh,auth_secret)
 VALUES(auth.uid(),p_endpoint,p_p256dh,p_auth)
 ON CONFLICT(endpoint) DO UPDATE SET p256dh=EXCLUDED.p256dh,auth_secret=EXCLUDED.auth_secret,updated_at=now()
 WHERE public.tbb_push_devices.user_id=auth.uid();
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION public.tbb_push_device_status(p_endpoint text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.tbb_push_approved() AND EXISTS(SELECT 1 FROM public.tbb_push_devices WHERE user_id=auth.uid() AND endpoint=p_endpoint)
$$;
CREATE OR REPLACE FUNCTION public.tbb_push_disable(p_endpoint text) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first';END IF;
 DELETE FROM public.tbb_push_devices WHERE user_id=auth.uid() AND endpoint=p_endpoint;RETURN true;
END $$;
CREATE OR REPLACE FUNCTION public.tbb_push_test(p_endpoint text) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d uuid;
BEGIN
 IF NOT public.tbb_push_approved() THEN RAISE EXCEPTION 'Approved membership required'; END IF;
 SELECT id INTO d FROM public.tbb_push_devices WHERE user_id=auth.uid() AND endpoint=p_endpoint;
 IF d IS NULL THEN RAISE EXCEPTION 'Enable remote notifications first';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('tbb_push_test:'||d::text));
 IF EXISTS(SELECT 1 FROM public.tbb_push_deliveries WHERE device_id=d AND kind='test' AND created_at>now()-interval '1 minute') THEN RAISE EXCEPTION 'Wait one minute before requesting another test';END IF;
 INSERT INTO public.tbb_push_deliveries(device_id,kind,event_key) VALUES(d,'test','test:'||gen_random_uuid()::text);
 RETURN true;
END $$;
-- Queue fan-out on new request, received mail, and transition to published.
CREATE OR REPLACE FUNCTION public.tbb_enqueue_remote_push() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE target uuid; k text; event_id text; rowdata jsonb:=to_jsonb(NEW); prior jsonb;
BEGIN
 IF TG_OP='UPDATE' THEN prior:=to_jsonb(OLD);END IF;
 IF NOT EXISTS(SELECT 1 FROM public.tbb_push_config WHERE id=1 AND public_key IS NOT NULL) THEN RETURN NEW; END IF;
 CASE TG_TABLE_NAME
 WHEN 'tbb_friend_requests' THEN
   IF COALESCE(rowdata->>'status','pending')<>'pending' OR (TG_OP='UPDATE' AND prior->>'status'='pending') THEN RETURN NEW; END IF;
   target:=(rowdata->>'receiver_id')::uuid;k:='friend';
   event_id:='friend:'||(rowdata->>'id')||':'||COALESCE(rowdata->>'updated_at',rowdata->>'created_at','');
 WHEN 'tbb_vm_messages' THEN
   SELECT CASE WHEN c.member_a::text=rowdata->>'sender_id' THEN c.member_b WHEN c.member_b::text=rowdata->>'sender_id' THEN c.member_a ELSE NULL END INTO target
     FROM public.tbb_vm_conversations c WHERE c.id::text=rowdata->>'conversation_id' AND c.status='accepted';
   k:='mail';event_id:='mail:'||(rowdata->>'id');
 WHEN 'tbb_post_announcements' THEN
   IF rowdata->>'status'<>'published' OR (TG_OP='UPDATE' AND prior->>'status'='published') THEN RETURN NEW;END IF;
   k:='announcement';event_id:='announcement:'||(rowdata->>'id')||':'||COALESCE(rowdata->>'published_at',rowdata->>'updated_at','');
 ELSE RETURN NEW;
 END CASE;
 IF event_id IS NULL OR (k<>'announcement' AND target IS NULL) THEN RETURN NEW; END IF;
 INSERT INTO public.tbb_push_deliveries(device_id,kind,event_key)
 SELECT d.id,k,event_id FROM public.tbb_push_devices d
 WHERE (k='announcement' OR d.user_id=target)
   AND EXISTS(SELECT 1 FROM public.tbb_memberships m WHERE m.user_id=d.user_id AND m.status='approved')
 ON CONFLICT(device_id,event_key) DO NOTHING;
 RETURN NEW;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'Remote push queue failed for %, SQLSTATE %',TG_TABLE_NAME,SQLSTATE;RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tbb_remote_push_friend ON public.tbb_friend_requests;
CREATE TRIGGER tbb_remote_push_friend AFTER INSERT OR UPDATE ON public.tbb_friend_requests FOR EACH ROW EXECUTE FUNCTION public.tbb_enqueue_remote_push();
DROP TRIGGER IF EXISTS tbb_remote_push_mail ON public.tbb_vm_messages;
CREATE TRIGGER tbb_remote_push_mail AFTER INSERT ON public.tbb_vm_messages FOR EACH ROW EXECUTE FUNCTION public.tbb_enqueue_remote_push();
DROP TRIGGER IF EXISTS tbb_remote_push_announcement ON public.tbb_post_announcements;
CREATE TRIGGER tbb_remote_push_announcement AFTER INSERT OR UPDATE ON public.tbb_post_announcements FOR EACH ROW EXECUTE FUNCTION public.tbb_enqueue_remote_push();
-- Worker leases batches so overlapping invocations do not send the same job simultaneously.
CREATE OR REPLACE FUNCTION public.tbb_push_claim(p_limit integer DEFAULT 20)
 RETURNS TABLE(job_id bigint,attempt integer,device_id uuid,endpoint text,p256dh text,auth_secret text,kind text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 DELETE FROM public.tbb_push_deliveries q WHERE q.created_at<now()-interval '1 day';
 RETURN QUERY WITH picked AS (
  SELECT q.id FROM public.tbb_push_deliveries q JOIN public.tbb_push_devices d ON d.id=q.device_id
  WHERE q.finished_at IS NULL AND q.attempts<5 AND q.next_attempt<=now() AND (q.lease_until IS NULL OR q.lease_until<now())
    AND EXISTS(SELECT 1 FROM public.tbb_memberships m WHERE m.user_id=d.user_id AND m.status='approved')
  ORDER BY CASE WHEN q.kind='test' THEN 0 ELSE 1 END,q.id
  LIMIT greatest(1,least(coalesce(p_limit,20),50)) FOR UPDATE OF q SKIP LOCKED
 ), claimed AS (
   UPDATE public.tbb_push_deliveries q SET attempts=q.attempts+1,lease_until=now()+interval '2 minutes'
   FROM picked WHERE q.id=picked.id RETURNING q.id,q.attempts,q.device_id,q.kind
 )
 SELECT c.id,c.attempts,d.id,d.endpoint,d.p256dh,d.auth_secret,c.kind FROM claimed c JOIN public.tbb_push_devices d ON d.id=c.device_id;
END $$;
CREATE OR REPLACE FUNCTION public.tbb_push_finish(p_id bigint,p_attempt integer,p_result text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d uuid;
BEGIN
 IF p_result NOT IN ('sent','gone','retry','drop') THEN RAISE EXCEPTION 'Invalid delivery result';END IF;
 IF p_result='gone' THEN
   SELECT q.device_id INTO d FROM public.tbb_push_deliveries q WHERE q.id=p_id AND q.attempts=p_attempt AND q.finished_at IS NULL FOR UPDATE;
   IF d IS NOT NULL THEN DELETE FROM public.tbb_push_devices WHERE id=d;END IF;RETURN;
 END IF;
 UPDATE public.tbb_push_deliveries q SET lease_until=NULL,
  finished_at=CASE WHEN p_result IN ('sent','drop') OR q.attempts>=5 THEN now() ELSE NULL END,
  next_attempt=now()+make_interval(mins=>least(60,1<<least(q.attempts,5)))
 WHERE q.id=p_id AND q.attempts=p_attempt AND q.finished_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.tbb_push_approved(),public.tbb_push_key(),public.tbb_push_endpoint_ok(text),public.tbb_push_register(text,text,text,text),public.tbb_push_device_status(text),public.tbb_push_disable(text),public.tbb_push_test(text),public.tbb_enqueue_remote_push(),public.tbb_push_claim(integer),public.tbb_push_finish(bigint,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_push_key(),public.tbb_push_register(text,text,text,text),public.tbb_push_device_status(text),public.tbb_push_disable(text),public.tbb_push_test(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_push_claim(integer),public.tbb_push_finish(bigint,integer,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
