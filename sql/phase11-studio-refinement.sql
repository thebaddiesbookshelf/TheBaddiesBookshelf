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

-- Extend announcement formatting without changing existing announcements or schedules.
BEGIN;
ALTER TABLE public.tbb_post_announcements DROP CONSTRAINT IF EXISTS tbb_post_studio_fields;
ALTER TABLE public.tbb_post_announcements ADD CONSTRAINT tbb_post_studio_fields CHECK (
  body_format IN ('plain','markdown','rich')
  AND (scheduled_at IS NULL OR (status='draft' AND isfinite(scheduled_at)))
  AND (image_url IS NULL OR (image_url ~ '^https://' AND length(image_url)<=2048))
  AND (image_path IS NULL OR image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg|webp|gif)$')
  AND (image_url IS NULL OR image_path IS NULL)
);
NOTIFY pgrst,'reload schema';
COMMIT;
-- Verify existing cards. If the original seed already ran, edits/deletions are retained.
SELECT placement, published, count(*) AS cards FROM public.tbb_event_cards GROUP BY placement,published ORDER BY placement,published;
