-- Editable homepage shelf cards. Seed original four cards without overwriting later edits.
BEGIN;
CREATE TABLE IF NOT EXISTS public.tbb_home_shelf_cards (
  slot smallint PRIMARY KEY CHECK (slot BETWEEN 1 AND 4),
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  detail text NOT NULL DEFAULT '' CHECK (char_length(detail) <= 200),
  artwork_url text NOT NULL DEFAULT '' CHECK (char_length(artwork_url) <= 2000),
  button_label text NOT NULL DEFAULT '' CHECK (char_length(button_label) <= 80),
  button_url text NOT NULL DEFAULT '' CHECK (char_length(button_url) <= 2000),
  rating smallint NOT NULL DEFAULT 0 CHECK (rating BETWEEN 0 AND 5),
  card_type text NOT NULL DEFAULT 'book' CHECK (card_type IN ('book','event')),
  enabled boolean NOT NULL DEFAULT true
);
INSERT INTO public.tbb_home_shelf_cards(slot,label,title,detail,artwork_url,button_label,button_url,rating,card_type)
VALUES
  (1,'Baddie Book Chain Read','Caraval','by Stephanie Garber','assets/bookcovers/caraval.jpg','Join Discussion','library.html',5,'book'),
  (2,'Baddie Book Chain Read','Their Vicious Games','by Joelle Wellington','assets/bookcovers/theirviciousgames.jpg','View Details','library.html',4,'book'),
  (3,'Next Readathon','The Neighborhood Crawl','October 24th – October 31st','assets/images/octoberreadathon.png','See Event','events.html',0,'event'),
  (4,'Anticipated Release','A Court of Splintered Harmony','by Sarah J. Maas','assets/bookcovers/acourtofsplinteredharmony.jpg','View Release','https://www.goodreads.com/book/show/31050358-a-court-of-splintered-harmony',5,'book')
ON CONFLICT(slot) DO NOTHING;
CREATE OR REPLACE FUNCTION public.tbb_home_shelf_is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT public.tbb_rd_is_admin(); $$;
REVOKE ALL ON FUNCTION public.tbb_home_shelf_is_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_home_shelf_is_admin() TO authenticated;
ALTER TABLE public.tbb_home_shelf_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_home_shelf_cards FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tbb_home_shelf_cards TO anon, authenticated;
GRANT UPDATE(label,title,detail,artwork_url,button_label,button_url,rating,card_type,enabled)
ON public.tbb_home_shelf_cards TO authenticated;
DROP POLICY IF EXISTS "Read visible homepage shelves" ON public.tbb_home_shelf_cards;
CREATE POLICY "Read visible homepage shelves" ON public.tbb_home_shelf_cards FOR SELECT TO anon, authenticated USING(enabled);
DROP POLICY IF EXISTS "Admin reads all homepage shelves" ON public.tbb_home_shelf_cards;
CREATE POLICY "Admin reads all homepage shelves" ON public.tbb_home_shelf_cards FOR SELECT TO authenticated USING(public.tbb_home_shelf_is_admin());
DROP POLICY IF EXISTS "Admin edits homepage shelves" ON public.tbb_home_shelf_cards;
CREATE POLICY "Admin edits homepage shelves" ON public.tbb_home_shelf_cards FOR UPDATE TO authenticated USING(public.tbb_home_shelf_is_admin()) WITH CHECK(public.tbb_home_shelf_is_admin());
COMMIT;
