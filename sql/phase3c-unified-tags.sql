-- TBB Phase 03C — one editable catalog tag system.
-- Run AFTER Phase 03 and 03B. The migration never updates/deletes a book.
-- It seeds existing genre options ONCE, merges existing exact-name tags,
-- maps old catalog main_tag values to the same IDs, and preserves prior assignments.
begin;

do $$ begin
  if to_regclass('public.tbb_vault_tags') is null
     or to_regclass('public.tbb_vault_book_tags') is null
     or to_regclass('public.tbb_vault_book_details') is null
     or to_regprocedure('public.tbb_vault_audio_is_admin()') is null then
    raise exception 'Run Phase 03 and 03B SQL migrations first.';
  end if;
end $$;

-- Stable aliases support old homepage genre links and CSV imports even after
-- renaming a tag. ON DELETE SET NULL is a tombstone, not a new tag.
create table if not exists public.tbb_vault_genre_map (
  source_key text primary key,
  match_kind text not null check (match_kind in ('regex','exact')),
  pattern text not null,
  tag_id uuid references public.tbb_vault_tags(id) on delete set null
);
alter table public.tbb_vault_genre_map enable row level security;
revoke all on table public.tbb_vault_genre_map from public, anon, authenticated;
grant select on table public.tbb_vault_genre_map to authenticated;
drop policy if exists "TBB genre aliases read" on public.tbb_vault_genre_map;
create policy "TBB genre aliases read" on public.tbb_vault_genre_map for select to authenticated
using (public.tbb_vault_audio_is_admin() or exists(
  select 1 from public.tbb_vault_tags t where t.id=tag_id and t.active
));

create or replace function public.tbb_vault_legacy_normalize(value text)
returns text language sql immutable security invoker set search_path=''
as $$ select btrim(regexp_replace(lower(coalesce(value,'')),'[^[:alnum:]]+',' ','g')) $$;
revoke all on function public.tbb_vault_legacy_normalize(text) from public,anon,authenticated;
grant execute on function public.tbb_vault_legacy_normalize(text) to authenticated;

-- Admin-only permanent deletion. FK cascade removes assignments, NOT books.
-- Synopses, covers, formats, collections, and existing access rules stay untouched.
grant delete on public.tbb_vault_tags to authenticated;
drop policy if exists "TBB tag catalog delete" on public.tbb_vault_tags;
create policy "TBB tag catalog delete" on public.tbb_vault_tags for delete to authenticated
using (public.tbb_vault_audio_is_admin());

-- Seed once; aliases survive as tombstones when deleted and prevent reseeding.
-- PostgreSQL's unique name index prevents a duplicate existing custom tag.
do $$
declare
  r record;
  existing_id uuid;
begin
  if exists (select 1 from public.tbb_vault_genre_map) then
    raise notice 'Unified genre tags already seeded; preserving existing administrator edits/deletions.';
    return;
  end if;

  for r in
    select * from (values
      ('dark-romance','Dark Romance','🥀','#602238','dark romance',false),
      ('erotica','Erotica','🌶️','#8a284c','erotica|smut',true),
      ('thriller','Thriller / Mystery','🔎','#355369','thriller|mystery|suspense|crime',false),
      ('historicalfiction','Historical Fiction','📜','#73513c','historical fiction',false),
      ('literaryfiction','Literary Fiction','🖋️','#624b67','literary fiction',false),
      ('nonfiction','Nonfiction','📖','#79622f','non fiction|nonfiction|memoir|biography|self help',false),
      ('scifi','Sci-Fi','🚀','#304f76','science fiction|sci fi|scifi|dystopi',false),
      ('manga','Manga / Graphic Novel','💥','#7e3b5a','graphic novel|manga|comic',false),
      ('ya','YA / Middle Grade','🌟','#655182','young adult|middle grade|(^| )ya( |$)',false),
      ('horror','Horror','🖤','#493444','horror',false),
      ('romantasy','Romantasy','🔮','#744982','romantasy|romantic fantasy|fantasy romance',false),
      ('fantasy','Fantasy','✨','#584779','fantasy|paranormal|magic|romantasy',false),
      ('urban','Urban','🤎','#76503b','urban',false),
      ('romance','Romance','💖','#a52a65','romance|romantic|romantasy',false),
      ('cozy','Cozy','☕','#486451','cozy|cosy',false),
      ('classic','Classics','👑','#82652e','classic',false)
    ) as seeds(key,name,emoji,color,pattern,adult_only)
  loop
    select t.id into existing_id from public.tbb_vault_tags t where lower(btrim(t.name))=lower(btrim(r.name));
    if existing_id is null then
      insert into public.tbb_vault_tags(name,emoji,background_start,text_color,adult_only,active)
        values(r.name,r.emoji,r.color,'#ffffff',r.adult_only,true)
        returning id into existing_id;
    elsif r.adult_only then
      -- Keep any already-existing age-restricted genre restricted.
      update public.tbb_vault_tags set adult_only=true where id=existing_id;
    end if;
    insert into public.tbb_vault_genre_map(source_key,match_kind,pattern,tag_id)
      values(r.key,'regex',r.pattern,existing_id);
  end loop;

  -- Bring unmatched, nonempty legacy catalog genre/category values into Existing
  -- Tags too. Reuse exact-name tags, and keep labels within the existing limit.
  for r in
    select norm,min(label) as label
    from (
      select public.tbb_vault_legacy_normalize(b.main_tag::text) norm,btrim(b.main_tag::text) label
      from public.tbb_books b where b.main_tag is not null
    ) raw
    where norm<>'' and norm not in ('18','18 plus','18 adult','18plus','adult','adults only')
      and not exists(select 1 from public.tbb_vault_genre_map m where m.match_kind='regex' and norm ~ m.pattern)
    group by norm
  loop
    select t.id into existing_id from public.tbb_vault_tags t where lower(btrim(t.name))=lower(btrim(left(r.label,60)));
    if existing_id is null then
      insert into public.tbb_vault_tags(name,emoji,background_start,text_color,adult_only,active)
      values(left(r.label,60),'','#65365e','#fff3fa',r.label ~ '18[[:space:]]*[+]',true)
      returning id into existing_id;
    end if;
    insert into public.tbb_vault_genre_map(source_key,match_kind,pattern,tag_id)
      values('raw:'||md5(r.norm),'exact',r.norm,existing_id)
      on conflict (source_key) do nothing;
  end loop;

  -- Seed existing genre-to-book relationships; preserve any manual tags.
  insert into public.tbb_vault_book_tags(book_id,tag_id)
  select distinct b.id,m.tag_id
  from public.tbb_books b
  cross join public.tbb_vault_genre_map m
  where m.tag_id is not null
    and case when m.match_kind='regex'
      then public.tbb_vault_legacy_normalize(b.main_tag::text) ~ m.pattern
      else public.tbb_vault_legacy_normalize(b.main_tag::text)=m.pattern end
  on conflict (book_id,tag_id) do nothing;
end $$;

-- Future admin CSV imports link to an existing tag by stable legacy mapping
-- or exact active label; no creation of new tags from arbitrary CSV values.
-- An unrelated update to a pre-existing book will never restore removed tags.
create or replace function public.tbb_vault_attach_import_tags()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare v_norm text;
begin
  if not public.tbb_vault_audio_is_admin() then return new; end if;
  v_norm:=public.tbb_vault_legacy_normalize(new.main_tag::text);
  if v_norm='' then return new; end if;
  insert into public.tbb_vault_book_tags(book_id,tag_id)
  select new.id,s.tag_id from (
    select m.tag_id from public.tbb_vault_genre_map m
    join public.tbb_vault_tags t on t.id=m.tag_id
    where t.active and case when m.match_kind='regex' then v_norm ~ m.pattern else v_norm=m.pattern end
    union
    select t.id from public.tbb_vault_tags t
    where t.active and public.tbb_vault_legacy_normalize(t.name)=v_norm
  ) s
  on conflict(book_id,tag_id) do nothing;
  return new;
end $$;
revoke all on function public.tbb_vault_attach_import_tags() from public,anon,authenticated;
grant execute on function public.tbb_vault_attach_import_tags() to authenticated;
drop trigger if exists tbb_vault_attach_import_tags_after_insert on public.tbb_books;
create trigger tbb_vault_attach_import_tags_after_insert
after insert on public.tbb_books for each row
execute function public.tbb_vault_attach_import_tags();

-- Accommodate migrated genres alongside previously assigned custom tags.
-- This same RPC saves a synopsis and its selected tags in one transaction.
create or replace function public.tbb_vault_save_book_details(p_book_id text,p_synopsis text,p_tag_ids uuid[])
returns void language plpgsql security invoker set search_path=''
as $$
declare
  v_book_id public.tbb_books.id%type;
  v_tags uuid[] := coalesce(p_tag_ids,array[]::uuid[]);
begin
  if not public.tbb_vault_audio_is_admin() then raise exception 'Approved admin access required'; end if;
  if char_length(coalesce(p_synopsis,''))>5000 or cardinality(v_tags)>60 then raise exception 'Synopsis or tag count exceeds limit'; end if;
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
