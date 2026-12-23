-- Phase 04: private reading goals and manually logged sessions.
-- Additive only; existing bookshelf entries, journals, shelves and tags are not changed.
begin;
create table if not exists public.tbb_bookshelf_goals (
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_year integer not null check(goal_year between 1900 and 2200),
  books_target integer check(books_target between 1 and 10000),
  pages_target integer check(pages_target between 1 and 10000000),
  minutes_target integer check(minutes_target between 1 and 525600),
  primary key(user_id,goal_year)
);
create table if not exists public.tbb_bookshelf_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_date date not null check(session_date between date '1900-01-01' and date '2200-12-31'),
  minutes integer not null check(minutes between 1 and 1440),
  note text check(char_length(note)<=200),
  created_at timestamptz not null default now()
);
create index if not exists tbb_bookshelf_sessions_user_date on public.tbb_bookshelf_sessions(user_id,session_date desc,id);
alter table public.tbb_bookshelf_goals enable row level security;
alter table public.tbb_bookshelf_sessions enable row level security;
revoke all on public.tbb_bookshelf_goals,public.tbb_bookshelf_sessions from public,anon,authenticated;
grant select,insert,update,delete on public.tbb_bookshelf_goals,public.tbb_bookshelf_sessions to authenticated;
-- Own records only, and approved membership required. No public/admin bypass.
drop policy if exists "TBB private goals owner" on public.tbb_bookshelf_goals;
create policy "TBB private goals owner" on public.tbb_bookshelf_goals for all to authenticated
using (user_id=(select auth.uid()) and exists(
  select 1 from public.tbb_memberships m where m.user_id=(select auth.uid()) and m.status='approved'
))
with check (user_id=(select auth.uid()) and exists(
  select 1 from public.tbb_memberships m where m.user_id=(select auth.uid()) and m.status='approved'
));
drop policy if exists "TBB private sessions owner" on public.tbb_bookshelf_sessions;
create policy "TBB private sessions owner" on public.tbb_bookshelf_sessions for all to authenticated
using (user_id=(select auth.uid()) and exists(
  select 1 from public.tbb_memberships m where m.user_id=(select auth.uid()) and m.status='approved'
))
with check (user_id=(select auth.uid()) and exists(
  select 1 from public.tbb_memberships m where m.user_id=(select auth.uid()) and m.status='approved'
));
commit;
