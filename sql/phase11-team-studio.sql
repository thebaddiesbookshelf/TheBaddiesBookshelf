-- TBB Phase 11: record of the Meet the Team and Team Studio migrations.
-- Base migration applied in SQL Editor; verify that the corrected colors migration
-- was also applied before installing the website files.
-- Do not run again unless restoring into an appropriate new/test database.
-- Depends on phase11-role-management.sql and existing membership tables.
BEGIN;
CREATE TABLE public.tbb_team_departments (
    department_key text PRIMARY KEY, label text NOT NULL,
    tagline text NOT NULL DEFAULT '', description text NOT NULL DEFAULT '',
    display_order integer NOT NULL DEFAULT 100
);
INSERT INTO public.tbb_team_departments (department_key,label,tagline,description,display_order) VALUES
('founder','Founder','The visionary behind TBB.','Responsible for the overall direction of TBB, big-picture decisions, and bringing every part of the community together.',1),
('admin','Admin','Supporting the vision.','Supporting the Founder and overseeing the day-to-day operations of TBB.',2),
('bookkeepers','Bookkeepers','The helping hands behind the scenes.','Our Bookkeepers help keep the bigger picture running smoothly and support TBB wherever they are needed. They may work across different areas and take on responsibilities outside one specific role.',3),
('ambassadors','Baddie Ambassadors','Your friendly faces when you first arrive!','Baddie Ambassadors help new members settle into TBB, find the roles that fit them, complete Baddies Orientation, and find their way around the community.',4),
('events','Event Curators','The Baddies behind the fun!','Our Event Curators brainstorm, plan, organize and help run readathons, challenges, games, activities and community events throughout TBB.',5),
('support','Support Team','Your go-to Baddies for all things help desk!','Responsible for help desk tickets, reward cash-ins, member questions, feedback, suggestions and other support-related requests.',6),
('vibes','Vibe Keepers','Keeping the vibes immaculate!','Our community moderation team helps maintain a safe, welcoming and enjoyable environment, handles warnings and rule violations, addresses concerns and keeps the community active and positive.',7),
('design','Design Team','The artists behind the bookshelf.','The Design Team handles templates, graphics, spreadsheets, posters and the visual side of TBB. As we move into 2027, TBB is taking an anti-AI approach to creative work and celebrating the creativity and talent of actual members of our community.',8),
('press','The Baddie Press','TBB''s official news and media crew.','Responsible for our official newsletter, social media content, community updates and other TBB-related media and communications.',9);

CREATE TABLE public.tbb_team_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), display_name text NOT NULL,
    departments text[] NOT NULL DEFAULT '{}', artwork_path text,
    display_order integer NOT NULL DEFAULT 100, published boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (length(btrim(display_name)) BETWEEN 1 AND 100),
    CHECK (departments <@ ARRAY['founder','admin','bookkeepers','ambassadors','events','support','vibes','design','press']::text[])
);
CREATE UNIQUE INDEX tbb_team_one_published_founder
ON public.tbb_team_members (published)
WHERE published = true AND departments @> ARRAY['founder']::text[];
CREATE TABLE public.tbb_team_introductions (
    member_id uuid PRIMARY KEY REFERENCES public.tbb_team_members(id),
    pronouns text NOT NULL DEFAULT '', timezone text NOT NULL DEFAULT '',
    baddie_since text NOT NULL DEFAULT '', team_since text NOT NULL DEFAULT '',
    favorite_genres text NOT NULL DEFAULT '', favorite_tropes text NOT NULL DEFAULT '',
    favorite_books text NOT NULL DEFAULT '', favorite_authors text NOT NULL DEFAULT '',
    beyond_bookshelf text NOT NULL DEFAULT '', personal_note text NOT NULL DEFAULT '',
    corner_label text NOT NULL DEFAULT '', corner_url text NOT NULL DEFAULT '',
    CHECK (corner_url = '' OR corner_url ~ '^https://')
);
CREATE OR REPLACE FUNCTION public.tbb_team_is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT public.tbb_rd_is_admin(); $$;
CREATE OR REPLACE FUNCTION public.tbb_team_is_approved()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.tbb_memberships WHERE user_id = auth.uid() AND status = 'approved'); $$;
REVOKE ALL ON FUNCTION public.tbb_team_is_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tbb_team_is_approved() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_team_is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_team_is_approved() TO authenticated;
ALTER TABLE public.tbb_team_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tbb_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tbb_team_introductions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_team_departments,public.tbb_team_members,public.tbb_team_introductions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tbb_team_departments,public.tbb_team_members TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.tbb_team_introductions TO authenticated;
GRANT INSERT, UPDATE ON public.tbb_team_members,public.tbb_team_departments TO authenticated;
CREATE POLICY "team departments public" ON public.tbb_team_departments FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "team departments admin edit" ON public.tbb_team_departments FOR UPDATE TO authenticated USING (public.tbb_team_is_admin()) WITH CHECK (public.tbb_team_is_admin());
CREATE POLICY "team published cards" ON public.tbb_team_members FOR SELECT TO anon, authenticated USING (published = true);
CREATE POLICY "team admin reads drafts" ON public.tbb_team_members FOR SELECT TO authenticated USING (public.tbb_team_is_admin());
CREATE POLICY "team admin creates cards" ON public.tbb_team_members FOR INSERT TO authenticated WITH CHECK (public.tbb_team_is_admin());
CREATE POLICY "team admin edits cards" ON public.tbb_team_members FOR UPDATE TO authenticated USING (public.tbb_team_is_admin()) WITH CHECK (public.tbb_team_is_admin());
CREATE POLICY "team introductions approved members" ON public.tbb_team_introductions FOR SELECT TO authenticated USING (
    public.tbb_team_is_approved() AND EXISTS (SELECT 1 FROM public.tbb_team_members m WHERE m.id = member_id AND m.published = true)
);
CREATE POLICY "team introductions admin read" ON public.tbb_team_introductions FOR SELECT TO authenticated USING (public.tbb_team_is_admin());
CREATE POLICY "team introductions admin create" ON public.tbb_team_introductions FOR INSERT TO authenticated WITH CHECK (public.tbb_team_is_admin());
CREATE POLICY "team introductions admin edit" ON public.tbb_team_introductions FOR UPDATE TO authenticated USING (public.tbb_team_is_admin()) WITH CHECK (public.tbb_team_is_admin());
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('tbb-team-artwork','tbb-team-artwork',false,10485760,ARRAY['image/png','image/jpeg','image/webp']);
CREATE POLICY "team published artwork" ON storage.objects FOR SELECT TO anon, authenticated USING (
    bucket_id = 'tbb-team-artwork' AND EXISTS (SELECT 1 FROM public.tbb_team_members m WHERE m.artwork_path = storage.objects.name AND m.published = true)
);
CREATE POLICY "team admin artwork access" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'tbb-team-artwork' AND public.tbb_team_is_admin());
CREATE POLICY "team admin artwork upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'tbb-team-artwork' AND public.tbb_team_is_admin());
INSERT INTO public.tbb_team_members (display_name,departments,display_order) VALUES
    ('Angel',ARRAY['founder'],1),('Jaiyah',ARRAY['admin'],2),('Salty',ARRAY['admin'],3);
COMMIT;

-- Corrected department colors and privacy settings.
BEGIN;
ALTER TABLE public.tbb_team_departments ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '#FF8ACD' CHECK (color ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.tbb_team_members ADD COLUMN IF NOT EXISTS accent_color text CHECK (accent_color IS NULL OR accent_color ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.tbb_team_departments ADD COLUMN IF NOT EXISTS show_public boolean NOT NULL DEFAULT true;
UPDATE public.tbb_team_departments SET color = CASE department_key
    WHEN 'admin' THEN '#F49AC2' WHEN 'ambassadors' THEN '#FF6F61'
    WHEN 'events' THEN '#B362FC' WHEN 'support' THEN '#799980' WHEN 'vibes' THEN '#003CD5'
    WHEN 'design' THEN '#C03336' WHEN 'press' THEN '#9EBCE0' ELSE color END;
UPDATE public.tbb_team_departments SET show_public = false WHERE department_key = 'bookkeepers';
ALTER POLICY "team departments public" ON public.tbb_team_departments USING (show_public = true);
CREATE POLICY "team departments admin read" ON public.tbb_team_departments FOR SELECT TO authenticated USING (public.tbb_team_is_admin());
UPDATE public.tbb_team_members SET accent_color = CASE display_name
    WHEN 'Jaiyah' THEN '#F49AC2' WHEN 'Salty' THEN '#9E6BFF' ELSE accent_color END
WHERE display_name IN ('Jaiyah','Salty') AND published = false;
INSERT INTO public.tbb_role_catalog (role_key,label,description,color,icon,protected,show_profile,requestable,display_order)
SELECT 'custom_team_' || department_key,label,description,color,
    CASE department_key WHEN 'ambassadors' THEN 'heart' WHEN 'events' THEN 'sparkles'
    WHEN 'support' THEN 'star' WHEN 'vibes' THEN 'shield' WHEN 'design' THEN 'flower'
    WHEN 'press' THEN 'bookmark' ELSE 'star' END,
    false,true,false,display_order+10
FROM public.tbb_team_departments WHERE department_key NOT IN ('founder','admin','bookkeepers')
ON CONFLICT (role_key) DO UPDATE SET color = EXCLUDED.color;
UPDATE public.tbb_role_catalog SET show_profile = false WHERE role_key = 'custom_team_bookkeepers';
COMMIT;
