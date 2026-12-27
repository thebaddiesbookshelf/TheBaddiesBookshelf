BEGIN;
CREATE TABLE IF NOT EXISTS public.tbb_event_cards(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 seed_key text UNIQUE,
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 160),
 category text NOT NULL CHECK(length(btrim(category)) BETWEEN 1 AND 100),
 date_label text NOT NULL CHECK(length(btrim(date_label)) BETWEEN 1 AND 100),
 description text NOT NULL CHECK(length(btrim(description)) BETWEEN 1 AND 3000),
 tags text[] NOT NULL DEFAULT '{}' CHECK(cardinality(tags)<=12),
 image_url text CHECK(image_url IS NULL OR (length(image_url)<=2048 AND (image_url ~ '^https://' OR (image_url ~ '^assets/images/' AND image_url !~ '\.\.')))),
 button_label text CHECK(button_label IS NULL OR length(button_label)<=80),
 button_url text CHECK(button_url IS NULL OR (length(button_url)<=2048 AND (button_url ~ '^https://' OR button_url ~ '^[a-zA-Z0-9_-]+\.html(#[a-zA-Z0-9_-]+)?$'))),
 placement text NOT NULL DEFAULT 'upcoming' CHECK(placement IN ('upcoming','past','spotlight')),
 published boolean NOT NULL DEFAULT false,
 is_featured boolean NOT NULL DEFAULT false,
 home_visible boolean NOT NULL DEFAULT false,
 sort_order integer NOT NULL DEFAULT 10 CHECK(sort_order BETWEEN 0 AND 10000),
 home_order integer NOT NULL DEFAULT 10 CHECK(home_order BETWEEN 0 AND 10000),
 icon text NOT NULL DEFAULT 'calendar' CHECK(icon IN ('calendar','book','movie','focus','heart','sparkle','community','trophy','ghost')),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(placement='upcoming' OR (NOT is_featured AND NOT home_visible))
);
CREATE UNIQUE INDEX IF NOT EXISTS tbb_one_event_spotlight ON public.tbb_event_cards((placement)) WHERE placement='spotlight' AND published;
ALTER TABLE public.tbb_event_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_event_cards FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.tbb_event_cards TO anon,authenticated;
GRANT INSERT,UPDATE,DELETE ON public.tbb_event_cards TO authenticated;
DROP POLICY IF EXISTS tbb_event_public_read ON public.tbb_event_cards;
CREATE POLICY tbb_event_public_read ON public.tbb_event_cards FOR SELECT TO anon,authenticated USING(published);
DROP POLICY IF EXISTS tbb_event_admin_read ON public.tbb_event_cards;
CREATE POLICY tbb_event_admin_read ON public.tbb_event_cards FOR SELECT TO authenticated USING(public.tbb_p7_admin());
DROP POLICY IF EXISTS tbb_event_admin_insert ON public.tbb_event_cards;
CREATE POLICY tbb_event_admin_insert ON public.tbb_event_cards FOR INSERT TO authenticated WITH CHECK(public.tbb_p7_admin());
DROP POLICY IF EXISTS tbb_event_admin_update ON public.tbb_event_cards;
CREATE POLICY tbb_event_admin_update ON public.tbb_event_cards FOR UPDATE TO authenticated USING(public.tbb_p7_admin()) WITH CHECK(public.tbb_p7_admin());
DROP POLICY IF EXISTS tbb_event_admin_delete ON public.tbb_event_cards;
CREATE POLICY tbb_event_admin_delete ON public.tbb_event_cards FOR DELETE TO authenticated USING(public.tbb_p7_admin());

-- Import the existing display cards once, preserving historical cards and familiar artwork.
-- Never run this seed again after deleting one of these legacy cards. Guarded by a marker.
CREATE TABLE IF NOT EXISTS public.tbb_event_studio_initialized(marker boolean PRIMARY KEY CHECK(marker));
ALTER TABLE public.tbb_event_studio_initialized ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_event_studio_initialized FROM PUBLIC,anon,authenticated;
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.tbb_event_studio_initialized WHERE marker) THEN
 INSERT INTO public.tbb_event_cards(seed_key,title,category,date_label,description,tags,image_url,button_label,placement,published,is_featured,home_visible,sort_order,home_order,icon)
 VALUES
 ('neighborhood','The Neighborhood Crawl','Featured Readathon','October 24th – October 31st','Make your way through the neighborhood one book at a time during a week of reading, challenges, and spooky surprises waiting around every corner.',ARRAY['Readathon','8 Days','Reading Sprints','Daily Tasks'],'assets/images/events/neighborhood-crawl2.png','View Event Details','upcoming',true,true,true,10,40,'heart'),
 ('ghost','Ghost Hunters','Community Event','October 2nd – October 4th','Form your crew, follow the clues, and work together to unravel a series of strange mysteries haunting the Hollow.',ARRAY['Crews','Mysteries','Teamwork'],'assets/images/events/ghost-hunters.png','Join the Hunt','upcoming',true,false,true,20,10,'ghost'),
 ('drivein','Spooky Drive-In','Movie Night','October 17th','Bring your snacks and commentary for movies, book adaptations, live reactions, and side conversations.',ARRAY['Movies','Live Chat'],'assets/images/events/spooky-drive-in.png','Save Your Seat','upcoming',true,false,true,30,20,'movie'),
 ('focus','Get It Done','Productivity Event','October 20th','Bring your current read, assignments, to-do list, or unfinished projects and spend some focused time getting things done alongside the baddies.',ARRAY['Focus','Study','Reading'],'assets/images/events/get-it-done.png','Lock In','upcoming',true,false,true,40,30,'focus'),
 ('academy','Nightfall Academy','Themed Community Event','October 8th - October 14th','Step into the academy to study magic, the supernatural, and mysteries beyond the ordinary world through themed classes, assignments, and reading.',ARRAY['Classes','Assignments','Mysteries'],'assets/images/events/nightfall-academy.png','Enter the Academy','upcoming',true,false,false,50,50,'book'),
 ('baddiedex','Baddiedex: Gotta Read ''Em All','Past Readathon','May 2026','A creature-catching readathon where baddies read, completed challenges, and captured custom BaddieMon along the way.',ARRAY[]::text[],'assets/images/events/baddiedex-readathon.png','View Memories','past',true,false,false,10,10,'trophy'),
 ('island','Baddie Island','Past Community Event','June 2026','A Love Island-inspired community event where baddies paired into duos for challenges, activities, and a week in paradise.',ARRAY[]::text[],'assets/images/events/baddie-island.png','View Memories','past',true,false,false,20,20,'heart'),
 ('hogwarts','Hogwarts Week','Past Readathon','September 2026','A magical school-themed readathon filled with reading, assignments, themed activities, and plenty of house spirit.',ARRAY[]::text[],'assets/images/events/hogwarts-week.png','View Memories','past',true,false,false,30,30,'book'),
 ('spotlight','Haunted Hollow','Monthly Event Theme','October','The path into Haunted Hollow is officially open! Spend October wandering through eerie reads, strange happenings, spooky challenges, and a few things that might be better left undiscovered.',ARRAY[]::text[],NULL,'Enter the Hollow','spotlight',true,false,false,10,10,'sparkle')
 ON CONFLICT(seed_key) DO NOTHING;
 INSERT INTO public.tbb_event_studio_initialized(marker) VALUES(true);
 END IF;
END $$;

-- Event artwork is deliberately public because the Events page is public.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('tbb-event-artwork','tbb-event-artwork',true,10485760,ARRAY['image/png','image/jpeg','image/webp','image/gif'])
 ON CONFLICT(id) DO NOTHING;
DROP POLICY IF EXISTS tbb_event_art_upload ON storage.objects;
CREATE POLICY tbb_event_art_upload ON storage.objects FOR INSERT TO authenticated
 WITH CHECK(bucket_id='tbb-event-artwork' AND public.tbb_p7_admin() AND (storage.foldername(name))[1]=auth.uid()::text);
DROP POLICY IF EXISTS tbb_event_art_upload_guard ON storage.objects;
CREATE POLICY tbb_event_art_upload_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK(bucket_id<>'tbb-event-artwork' OR (public.tbb_p7_admin() AND (storage.foldername(name))[1]=auth.uid()::text));
DROP POLICY IF EXISTS tbb_event_art_update_guard ON storage.objects;
CREATE POLICY tbb_event_art_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
 USING(bucket_id<>'tbb-event-artwork') WITH CHECK(bucket_id<>'tbb-event-artwork');
DROP POLICY IF EXISTS tbb_event_art_delete_guard ON storage.objects;
CREATE POLICY tbb_event_art_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING(bucket_id<>'tbb-event-artwork');
DROP POLICY IF EXISTS tbb_event_art_anon_guard ON storage.objects;
CREATE POLICY tbb_event_art_anon_guard ON storage.objects AS RESTRICTIVE FOR ALL TO anon
 USING(bucket_id<>'tbb-event-artwork') WITH CHECK(bucket_id<>'tbb-event-artwork');
NOTIFY pgrst,'reload schema';
COMMIT;

-- Explicit user-requested restoration of missing original cards. Never overwrite existing rows.
BEGIN;
CREATE OR REPLACE FUNCTION public.tbb_restore_october_event_cards() RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer;
BEGIN
 IF (auth.role() = 'authenticated' OR auth.uid() IS NOT NULL) AND NOT COALESCE(public.tbb_p7_admin(),false) THEN RAISE EXCEPTION 'Admin access required'; END IF;
INSERT INTO public.tbb_event_cards(seed_key,title,category,date_label,description,tags,image_url,button_label,placement,published,is_featured,home_visible,sort_order,home_order,icon)
SELECT v.* FROM (VALUES
 ('neighborhood','The Neighborhood Crawl','Featured Readathon','October 24th – October 31st','Make your way through the neighborhood one book at a time during a week of reading, challenges, and spooky surprises waiting around every corner.',ARRAY['Readathon','8 Days','Reading Sprints','Daily Tasks'],'assets/images/events/neighborhood-crawl2.png','View Event Details','upcoming',true,true,true,10,40,'heart'),
 ('ghost','Ghost Hunters','Community Event','October 2nd – October 4th','Form your crew, follow the clues, and work together to unravel a series of strange mysteries haunting the Hollow.',ARRAY['Crews','Mysteries','Teamwork'],'assets/images/events/ghost-hunters.png','Join the Hunt','upcoming',true,false,true,20,10,'ghost'),
 ('drivein','Spooky Drive-In','Movie Night','October 17th','Bring your snacks and commentary for movies, book adaptations, live reactions, and side conversations.',ARRAY['Movies','Live Chat'],'assets/images/events/spooky-drive-in.png','Save Your Seat','upcoming',true,false,true,30,20,'movie'),
 ('focus','Get It Done','Productivity Event','October 20th','Bring your current read, assignments, to-do list, or unfinished projects and spend some focused time getting things done alongside the baddies.',ARRAY['Focus','Study','Reading'],'assets/images/events/get-it-done.png','Lock In','upcoming',true,false,true,40,30,'focus'),
 ('academy','Nightfall Academy','Themed Community Event','October 8th - October 14th','Step into the academy to study magic, the supernatural, and mysteries beyond the ordinary world through themed classes, assignments, and reading.',ARRAY['Classes','Assignments','Mysteries'],'assets/images/events/nightfall-academy.png','Enter the Academy','upcoming',true,false,false,50,50,'book'),
 ('baddiedex','Baddiedex: Gotta Read ''Em All','Past Readathon','May 2026','A creature-catching readathon where baddies read, completed challenges, and captured custom BaddieMon along the way.',ARRAY[]::text[],'assets/images/events/baddiedex-readathon.png','View Memories','past',true,false,false,10,10,'trophy'),
 ('island','Baddie Island','Past Community Event','June 2026','A Love Island-inspired community event where baddies paired into duos for challenges, activities, and a week in paradise.',ARRAY[]::text[],'assets/images/events/baddie-island.png','View Memories','past',true,false,false,20,20,'heart'),
 ('hogwarts','Hogwarts Week','Past Readathon','September 2026','A magical school-themed readathon filled with reading, assignments, themed activities, and plenty of house spirit.',ARRAY[]::text[],'assets/images/events/hogwarts-week.png','View Memories','past',true,false,false,30,30,'book'),
 ('spotlight','Haunted Hollow','Monthly Event Theme','October','The path into Haunted Hollow is officially open! Spend October wandering through eerie reads, strange happenings, spooky challenges, and a few things that might be better left undiscovered.',ARRAY[]::text[],NULL,'Enter the Hollow','spotlight',true,false,false,10,10,'sparkle')) AS v(seed_key,title,category,date_label,description,tags,image_url,button_label,placement,published,is_featured,home_visible,sort_order,home_order,icon)
WHERE NOT EXISTS(SELECT 1 FROM public.tbb_event_cards e WHERE e.seed_key=v.seed_key OR (e.title=v.title AND e.placement=v.placement))
ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.tbb_restore_october_event_cards() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_restore_october_event_cards() TO authenticated;
SELECT public.tbb_restore_october_event_cards() AS restored_missing_cards;
NOTIFY pgrst,'reload schema';
COMMIT;
SELECT placement,published,count(*) AS cards FROM public.tbb_event_cards GROUP BY placement,published ORDER BY placement,published;

-- TBB: two-stage Central Time launch and global overrides. No user data overwritten.
BEGIN;
CREATE TABLE IF NOT EXISTS public.tbb_activity_launch(
 id smallint PRIMARY KEY CHECK(id=1),
 override text NOT NULL DEFAULT 'auto' CHECK(override IN ('auto','open','preview','closed'))
);
INSERT INTO public.tbb_activity_launch(id,override) VALUES(1,'auto') ON CONFLICT(id) DO NOTHING;
ALTER TABLE public.tbb_activity_launch ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_activity_launch FROM PUBLIC,anon,authenticated;
GRANT SELECT,UPDATE(override) ON public.tbb_activity_launch TO authenticated;
DROP POLICY IF EXISTS launch_admin_read ON public.tbb_activity_launch;
CREATE POLICY launch_admin_read ON public.tbb_activity_launch FOR SELECT TO authenticated USING(public.tbb_p7_admin());
DROP POLICY IF EXISTS launch_admin_update ON public.tbb_activity_launch;
CREATE POLICY launch_admin_update ON public.tbb_activity_launch FOR UPDATE TO authenticated USING(public.tbb_p7_admin()) WITH CHECK(public.tbb_p7_admin());
CREATE OR REPLACE FUNCTION public.tbb_activity_launch_status() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE m text; core text; monthly text;
BEGIN
 SELECT override INTO m FROM public.tbb_activity_launch WHERE id=1;
 IF m IS NULL THEN RAISE EXCEPTION 'Launch settings missing'; END IF;
 IF m='auto' THEN
   core:=CASE WHEN now() >= timestamptz '2027-01-01 00:00:00-06' THEN 'open'
              WHEN now() >= timestamptz '2026-12-30 00:00:00-06' THEN 'preview' ELSE 'closed' END;
   monthly:=CASE WHEN now() >= timestamptz '2027-01-01 00:00:00-06' THEN 'open' ELSE 'preview' END;
 ELSE core:=m; monthly:=m;
 END IF;
 RETURN jsonb_build_object('override',m,'annual',core,'bimonthly',core,'monthly',monthly);
END $$;
REVOKE ALL ON FUNCTION public.tbb_activity_launch_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_activity_launch_status() TO authenticated;
-- Enforce participation in the database, not just by hiding form buttons.
-- Server/service-role maintenance and migrations remain possible; normal signed-in members
-- (including staff testing as members) are subject to the same gate.
CREATE OR REPLACE FUNCTION public.tbb_guard_activity_launch() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rowdata jsonb; olddata jsonb; grp text:=TG_ARGV[0]; applies boolean:=true; settings jsonb;
BEGIN
 IF auth.uid() IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_OP='DELETE' THEN rowdata:=to_jsonb(OLD); ELSE rowdata:=to_jsonb(NEW); END IF;
 IF TG_OP='UPDATE' THEN olddata:=to_jsonb(OLD); END IF;
 IF TG_ARGV[1]='edition' THEN
   applies:=COALESCE(rowdata->>'edition','')='2027' OR COALESCE(olddata->>'edition','')='2027';
 ELSIF TG_ARGV[1]='month' THEN
   applies:=COALESCE(rowdata->>'month','') LIKE '2027-%' OR COALESCE(olddata->>'month','') LIKE '2027-%';
 ELSIF TG_ARGV[1]='legacy' THEN
   SELECT EXISTS(SELECT 1 FROM public.tbb_challenges c
      WHERE c.id::text IN (rowdata->>'challenge_id',olddata->>'challenge_id')
        AND c.start_date >= date '2027-01-01' AND c.start_date < date '2028-01-01') INTO applies;
 END IF;
 IF applies THEN
   settings:=public.tbb_activity_launch_status();
   IF settings->>grp <> 'open' THEN RAISE EXCEPTION 'Activity participation is read-only or closed. Check Activity Hub.' USING ERRCODE='42501'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
REVOKE ALL ON FUNCTION public.tbb_guard_activity_launch() FROM PUBLIC,anon,authenticated;
DO $$
DECLARE r record;
BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('tbb_annual_reads','annual','edition'),('tbb_annual_entries','annual','edition'),('tbb_annual_enrollment','annual','edition'),
  ('tbb_dreambooks','annual','edition'),('tbb_dreams','annual','edition'),
  ('tbb_january_bingo_entries','monthly','all'),('tbb_alphabet_entries','monthly','month'),
  ('tbb_challenge_boards','monthly','legacy'),('tbb_challenge_progress','monthly','legacy'),('tbb_az_claims','monthly','legacy')
 ) AS t(table_name,grp,scope)
 LOOP
   IF to_regclass('public.'||r.table_name) IS NOT NULL THEN
     EXECUTE format('DROP TRIGGER IF EXISTS tbb_launch_guard ON public.%I',r.table_name);
     EXECUTE format('CREATE TRIGGER tbb_launch_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tbb_guard_activity_launch(%L,%L)',r.table_name,r.grp,r.scope);
   ELSE
     RAISE NOTICE 'Activity table % not found; no launch trigger installed there',r.table_name;
   END IF;
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
SELECT public.tbb_activity_launch_status() AS launch_status;

SELECT placement,published,count(*) AS cards FROM public.tbb_event_cards GROUP BY placement,published ORDER BY placement,published;
