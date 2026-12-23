-- TBB Phase 03B — Book Entry, synopses and customizable catalog tags.
-- Run AFTER phase3-audiobooks.sql (uses its approved-admin and book-access helpers).
-- This adds separate metadata tables; it does not rewrite any existing books.
begin;

do $$ begin
  if to_regprocedure('public.tbb_vault_audio_is_admin()') is null
     or to_regprocedure('public.tbb_vault_audio_can_read_book(text)') is null then
    raise exception 'Run the Phase 03 audiobook migration first.';
  end if;
end $$;

create table if not exists public.tbb_vault_tags (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  emoji text not null default '' check (char_length(emoji)<=24),
  background_start text not null check (background_start ~ '^#[0-9a-fA-F]{6}$'),
  background_end text check (background_end is null or background_end ~ '^#[0-9a-fA-F]{6}$'),
  text_color text not null check (text_color ~ '^#[0-9a-fA-F]{6}$'),
  adult_only boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists tbb_vault_tags_name_unique on public.tbb_vault_tags(lower(btrim(name)));

do $$
declare book_id_type text;
begin
  select pg_catalog.format_type(a.atttypid,a.atttypmod) into book_id_type
  from pg_catalog.pg_attribute a
  where a.attrelid='public.tbb_books'::regclass and a.attname='id' and a.attnum>0 and not a.attisdropped;
  if book_id_type is null then raise exception 'Missing public.tbb_books.id'; end if;
  if to_regclass('public.tbb_vault_book_details') is null then
    execute format($create$
      create table public.tbb_vault_book_details (
        book_id %s primary key references public.tbb_books(id) on delete cascade,
        synopsis text check (synopsis is null or char_length(synopsis)<=5000)
      )
    $create$,book_id_type);
  end if;
  if to_regclass('public.tbb_vault_book_tags') is null then
    execute format($create$
      create table public.tbb_vault_book_tags (
        id uuid primary key default gen_random_uuid(),
        book_id %s not null references public.tbb_books(id) on delete cascade,
        tag_id uuid not null references public.tbb_vault_tags(id) on delete cascade,
        unique(book_id,tag_id)
      )
    $create$,book_id_type);
  end if;
end $$;
create index if not exists tbb_vault_book_tags_tag_idx on public.tbb_vault_book_tags(tag_id);

alter table public.tbb_vault_tags enable row level security;
alter table public.tbb_vault_book_details enable row level security;
alter table public.tbb_vault_book_tags enable row level security;

revoke all on table public.tbb_vault_tags,public.tbb_vault_book_details,public.tbb_vault_book_tags from public,anon,authenticated;
grant select on table public.tbb_vault_tags,public.tbb_vault_book_details,public.tbb_vault_book_tags to authenticated;
grant insert(name,emoji,background_start,background_end,text_color,adult_only,active) on public.tbb_vault_tags to authenticated;
grant update(name,emoji,background_start,background_end,text_color,adult_only,active) on public.tbb_vault_tags to authenticated;
grant insert(book_id,synopsis) on public.tbb_vault_book_details to authenticated;
grant update(synopsis) on public.tbb_vault_book_details to authenticated;
grant insert(book_id,tag_id) on public.tbb_vault_book_tags to authenticated;
grant delete on public.tbb_vault_book_tags to authenticated;

drop policy if exists "TBB tag catalog read" on public.tbb_vault_tags;
create policy "TBB tag catalog read" on public.tbb_vault_tags for select to authenticated using (
  public.tbb_vault_audio_is_admin()
  or (
    active and exists(select 1 from public.tbb_memberships m where m.user_id=(select auth.uid()) and m.status='approved')
    and (not adult_only or exists(select 1 from public.tbb_member_age_groups a where a.user_id=(select auth.uid()) and a.age_group='adult'))
  )
);
drop policy if exists "TBB tag catalog insert" on public.tbb_vault_tags;
create policy "TBB tag catalog insert" on public.tbb_vault_tags for insert to authenticated with check(public.tbb_vault_audio_is_admin());
drop policy if exists "TBB tag catalog edit" on public.tbb_vault_tags;
create policy "TBB tag catalog edit" on public.tbb_vault_tags for update to authenticated using(public.tbb_vault_audio_is_admin()) with check(public.tbb_vault_audio_is_admin());

drop policy if exists "TBB synopsis read" on public.tbb_vault_book_details;
create policy "TBB synopsis read" on public.tbb_vault_book_details for select to authenticated using (
  public.tbb_vault_audio_is_admin() or public.tbb_vault_audio_can_read_book(book_id::text)
);
drop policy if exists "TBB synopsis insert" on public.tbb_vault_book_details;
create policy "TBB synopsis insert" on public.tbb_vault_book_details for insert to authenticated with check(public.tbb_vault_audio_is_admin());
drop policy if exists "TBB synopsis edit" on public.tbb_vault_book_details;
create policy "TBB synopsis edit" on public.tbb_vault_book_details for update to authenticated using(public.tbb_vault_audio_is_admin()) with check(public.tbb_vault_audio_is_admin());

drop policy if exists "TBB book tags read" on public.tbb_vault_book_tags;
create policy "TBB book tags read" on public.tbb_vault_book_tags for select to authenticated using (
  public.tbb_vault_audio_is_admin() or (
    public.tbb_vault_audio_can_read_book(book_id::text)
    and exists(select 1 from public.tbb_vault_tags t where t.id=tag_id and t.active)
  )
);
drop policy if exists "TBB book tags assign" on public.tbb_vault_book_tags;
create policy "TBB book tags assign" on public.tbb_vault_book_tags for insert to authenticated with check(public.tbb_vault_audio_is_admin());
drop policy if exists "TBB book tags unassign" on public.tbb_vault_book_tags;
create policy "TBB book tags unassign" on public.tbb_vault_book_tags for delete to authenticated using(public.tbb_vault_audio_is_admin());

-- One transaction saves the synopsis and all current assignments together.
-- SECURITY INVOKER: callers are subject to the RLS policies above.
create or replace function public.tbb_vault_save_book_details(p_book_id text,p_synopsis text,p_tag_ids uuid[])
returns void language plpgsql security invoker set search_path=''
as $$
declare
  v_book_id public.tbb_books.id%type;
  v_tags uuid[] := coalesce(p_tag_ids,array[]::uuid[]);
begin
  if not public.tbb_vault_audio_is_admin() then raise exception 'Approved admin access required'; end if;
  if char_length(coalesce(p_synopsis,''))>5000 or cardinality(v_tags)>30 then raise exception 'Synopsis or tag count exceeds limit'; end if;
  select b.id into v_book_id from public.tbb_books b where b.id::text=p_book_id;
  if not found then raise exception 'Book does not exist or is inaccessible'; end if;
  insert into public.tbb_vault_book_details(book_id,synopsis)
    values(v_book_id,nullif(btrim(p_synopsis),''))
    on conflict(book_id) do update set synopsis=excluded.synopsis;
  delete from public.tbb_vault_book_tags where book_id=v_book_id;
  insert into public.tbb_vault_book_tags(book_id,tag_id)
    select v_book_id, tag_id from (select distinct unnest(v_tags) as tag_id) x;
end $$;
revoke all on function public.tbb_vault_save_book_details(text,text,uuid[]) from public,anon,authenticated;
grant execute on function public.tbb_vault_save_book_details(text,text,uuid[]) to authenticated;
commit;
