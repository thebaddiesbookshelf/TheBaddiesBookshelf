-- TBB phase 03: new audiobook chapters + private audio storage.
-- Run this migration in the current TBB Supabase project's SQL Editor.
-- Existing books, download links, covers, series, members and records are NOT updated.
-- New policies only target the new audiobook bucket/table.
begin;

-- Discover the exact existing tbb_books.id type rather than assuming UUID/bigint.
do $$
declare book_id_type text;
begin
  select pg_catalog.format_type(a.atttypid,a.atttypmod) into book_id_type
  from pg_catalog.pg_attribute a
  where a.attrelid='public.tbb_books'::regclass and a.attname='id' and a.attnum>0 and not a.attisdropped;
  if book_id_type is null then raise exception 'Missing public.tbb_books.id'; end if;
  if to_regclass('public.tbb_vault_audio_tracks') is null then
    execute format($create$
      create table public.tbb_vault_audio_tracks (
        id uuid primary key default gen_random_uuid(),
        book_id %s not null references public.tbb_books(id) on delete cascade,
        track_no integer not null check (track_no between 1 and 100000),
        label text not null check (char_length(btrim(label)) between 1 and 200),
        storage_path text not null unique check (char_length(storage_path) between 3 and 400),
        content_type text not null check (content_type in ('audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/wav','audio/flac')),
        byte_size bigint not null check (byte_size between 1 and 524288000),
        created_at timestamptz not null default now(),
        unique (book_id, track_no),
        check (split_part(storage_path,'/',1)=book_id::text)
      )
    $create$,book_id_type);
  end if;
end $$;

alter table public.tbb_vault_audio_tracks enable row level security;
revoke all on table public.tbb_vault_audio_tracks from public, anon, authenticated;
grant select on table public.tbb_vault_audio_tracks to authenticated;
grant insert (book_id,track_no,label,storage_path,content_type,byte_size)
  on table public.tbb_vault_audio_tracks to authenticated;
grant update (track_no,label) on table public.tbb_vault_audio_tracks to authenticated;
grant delete on table public.tbb_vault_audio_tracks to authenticated;

-- SECURITY INVOKER preserves the existing visibility rules on memberships,
-- roles, age verification and the underlying book catalog.
create or replace function public.tbb_vault_audio_is_admin()
returns boolean language sql stable security invoker set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (select 1 from public.tbb_memberships m where m.user_id=(select auth.uid()) and m.status='approved')
    and exists (select 1 from public.tbb_user_roles r where r.user_id=(select auth.uid()) and r.role='admin')
$$;

create or replace function public.tbb_vault_audio_can_read_book(p_book_id text)
returns boolean language sql stable security invoker set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (select 1 from public.tbb_memberships m where m.user_id=(select auth.uid()) and m.status='approved')
    and exists (
      select 1 from public.tbb_books b
      where b.id::text=p_book_id
        and (
          (
            lower(coalesce(b.collection::text,'')) not like 'adult-%'
            and lower(coalesce(b.main_tag::text,'')) !~ '(erotica|smut|18[[:space:]]*[+]|18 plus|18 adult)'
          )
          or exists (select 1 from public.tbb_member_age_groups a where a.user_id=(select auth.uid()) and a.age_group='adult')
        )
    )
$$;
revoke all on function public.tbb_vault_audio_is_admin() from public, anon, authenticated;
revoke all on function public.tbb_vault_audio_can_read_book(text) from public, anon, authenticated;
grant execute on function public.tbb_vault_audio_is_admin() to authenticated;
grant execute on function public.tbb_vault_audio_can_read_book(text) to authenticated;

drop policy if exists "TBB audio metadata read" on public.tbb_vault_audio_tracks;
create policy "TBB audio metadata read" on public.tbb_vault_audio_tracks for select to authenticated
  using (public.tbb_vault_audio_is_admin() or public.tbb_vault_audio_can_read_book(book_id::text));

drop policy if exists "TBB audio metadata insert" on public.tbb_vault_audio_tracks;
create policy "TBB audio metadata insert" on public.tbb_vault_audio_tracks for insert to authenticated
  with check (public.tbb_vault_audio_is_admin());

drop policy if exists "TBB audio metadata update" on public.tbb_vault_audio_tracks;
create policy "TBB audio metadata update" on public.tbb_vault_audio_tracks for update to authenticated
  using (public.tbb_vault_audio_is_admin()) with check (public.tbb_vault_audio_is_admin());

drop policy if exists "TBB audio metadata delete" on public.tbb_vault_audio_tracks;
create policy "TBB audio metadata delete" on public.tbb_vault_audio_tracks for delete to authenticated
  using (public.tbb_vault_audio_is_admin());

-- Private, audio-only bucket. NULL inherits the project's global upload limit;
-- this avoids conflicting with the user's Supabase plan/settings.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('tbb-vault-audiobooks','tbb-vault-audiobooks',false,null,
        array['audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/wav','audio/flac']::text[])
on conflict (id) do nothing;
do $$ begin
  if exists(select 1 from storage.buckets where id='tbb-vault-audiobooks' and public=true) then
    raise exception 'The audiobook bucket is public. Make it private before installing these policies.';
  end if;
end $$;

-- The metadata read policy determines which linked files an approved member
-- can sign for playback. Admins may additionally manage not-yet-linked files.
drop policy if exists "TBB audio storage read" on storage.objects;
create policy "TBB audio storage read" on storage.objects for select to authenticated
  using (bucket_id='tbb-vault-audiobooks' and
    (public.tbb_vault_audio_is_admin() or exists
      (select 1 from public.tbb_vault_audio_tracks t where t.storage_path=storage.objects.name)));
drop policy if exists "TBB audio storage insert" on storage.objects;
create policy "TBB audio storage insert" on storage.objects for insert to authenticated
  with check (bucket_id='tbb-vault-audiobooks' and public.tbb_vault_audio_is_admin());
drop policy if exists "TBB audio storage delete" on storage.objects;
create policy "TBB audio storage delete" on storage.objects for delete to authenticated
  using (bucket_id='tbb-vault-audiobooks' and public.tbb_vault_audio_is_admin());

-- Restrictive guards additionally prevent existing broad permissive Storage
-- rules from accidentally granting audiobook access. Other buckets pass these
-- guards unchanged. No overwrite/update is allowed; upload a new unique file.
drop policy if exists "TBB audio storage guard read" on storage.objects;
create policy "TBB audio storage guard read" on storage.objects as restrictive for select to authenticated
  using (case when bucket_id='tbb-vault-audiobooks' then
    (public.tbb_vault_audio_is_admin() or exists
      (select 1 from public.tbb_vault_audio_tracks t where t.storage_path=storage.objects.name))
    else true end);
drop policy if exists "TBB audio storage guard insert" on storage.objects;
create policy "TBB audio storage guard insert" on storage.objects as restrictive for insert to authenticated
  with check (case when bucket_id='tbb-vault-audiobooks' then public.tbb_vault_audio_is_admin() else true end);
drop policy if exists "TBB audio storage guard delete" on storage.objects;
create policy "TBB audio storage guard delete" on storage.objects as restrictive for delete to authenticated
  using (case when bucket_id='tbb-vault-audiobooks' then public.tbb_vault_audio_is_admin() else true end);
drop policy if exists "TBB audio storage guard update" on storage.objects;
create policy "TBB audio storage guard update" on storage.objects as restrictive for update to authenticated
  using (bucket_id <> 'tbb-vault-audiobooks') with check (bucket_id <> 'tbb-vault-audiobooks');
drop policy if exists "TBB audio storage guard anonymous" on storage.objects;
create policy "TBB audio storage guard anonymous" on storage.objects as restrictive for all to anon
  using (bucket_id <> 'tbb-vault-audiobooks') with check (bucket_id <> 'tbb-vault-audiobooks');

commit;
