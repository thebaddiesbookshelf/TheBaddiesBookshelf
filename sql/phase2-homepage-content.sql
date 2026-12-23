-- OPTIONAL Phase 02 migration: public homepage text, approved admins only write.
-- Run in the Supabase SQL Editor after backing up your project.
-- No existing member, book, role, or reading records are modified.
begin;
create table if not exists public.tbb_homepage_content (
  id smallint primary key check (id = 1),
  hero_description text check (char_length(hero_description) <= 200),
  theme_month text check (char_length(theme_month) <= 30),
  theme_title text check (char_length(theme_title) <= 80),
  theme_description text check (char_length(theme_description) <= 800)
);
insert into public.tbb_homepage_content (id) values (1) on conflict (id) do nothing;
alter table public.tbb_homepage_content enable row level security;
revoke all on table public.tbb_homepage_content from public, anon, authenticated;
grant select on table public.tbb_homepage_content to anon, authenticated;
grant update (hero_description, theme_month, theme_title, theme_description)
  on table public.tbb_homepage_content to authenticated;
drop policy if exists "Public homepage text read" on public.tbb_homepage_content;
create policy "Public homepage text read" on public.tbb_homepage_content
  for select to anon, authenticated using (id = 1);
drop policy if exists "Approved admins edit homepage text" on public.tbb_homepage_content;
create policy "Approved admins edit homepage text" on public.tbb_homepage_content
  for update to authenticated
  using (
    id = 1
    and exists (select 1 from public.tbb_memberships m where m.user_id = (select auth.uid()) and m.status = 'approved')
    and exists (select 1 from public.tbb_user_roles r where r.user_id = (select auth.uid()) and r.role = 'admin')
  )
  with check (
    id = 1
    and exists (select 1 from public.tbb_memberships m where m.user_id = (select auth.uid()) and m.status = 'approved')
    and exists (select 1 from public.tbb_user_roles r where r.user_id = (select auth.uid()) and r.role = 'admin')
  );
commit;
