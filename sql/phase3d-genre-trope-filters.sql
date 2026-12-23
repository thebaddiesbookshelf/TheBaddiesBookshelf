-- TBB Phase 03D — separate genre and trope filters, one Tag Studio.
-- After 03C. No book/tag assignment rows are deleted or rewritten.
begin;
do $$ begin
  if to_regclass('public.tbb_vault_tags') is null
     or to_regclass('public.tbb_vault_genre_map') is null then
    raise exception 'Run the Phase 03, 03B and 03C migrations first.';
  end if;
end $$;

-- Classify established catalog genres by their existing legacy map.
-- Remaining custom tags are initially tropes; admins can reclassify them.
-- Only classify once, preserving later administrator edits on reruns.
do $$ begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='tbb_vault_tags' and column_name='tag_kind'
  ) then
    alter table public.tbb_vault_tags add column tag_kind text not null default 'trope'
      check (tag_kind in ('genre','trope'));
    update public.tbb_vault_tags t set tag_kind='genre'
    where exists (select 1 from public.tbb_vault_genre_map m where m.tag_id=t.id);
  end if;
end $$;
grant insert(tag_kind), update(tag_kind) on public.tbb_vault_tags to authenticated;
-- Existing approved-admin-only RLS policies still govern inserts and edits.
-- Existing tag-read policies still govern visibility, including adult-only tags.
commit;
