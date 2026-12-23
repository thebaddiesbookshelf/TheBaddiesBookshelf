-- PHASE 10 ONLY. Do not execute yet. Existing Baddie Post rows remain intact.
-- Inspect columns, constraints, publish triggers and existing RLS first:
select column_name,data_type,is_nullable,column_default
from information_schema.columns
where table_schema='public' and table_name='tbb_post_announcements'
order by ordinal_position;
select policyname,cmd,roles,qual,with_check from pg_policies
where schemaname='public' and tablename='tbb_post_announcements';
begin;
alter table public.tbb_post_announcements
  add column if not exists discord_message_id text;
create unique index if not exists tbb_post_announcements_discord_message_id_uidx
  on public.tbb_post_announcements(discord_message_id);
commit;
-- Keep existing announcement RLS and policies unchanged. This identifier makes
-- retries idempotent; manually archived announcements are not republished.
