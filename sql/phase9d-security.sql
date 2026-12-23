-- Apply after Phase 07. No account or reading data is modified.
begin;
alter function public.tbb_p7_approved() set search_path = public, pg_temp;
alter function public.tbb_p7_admin() set search_path = public, pg_temp;
alter function public.tbb_p7_profile_roles(uuid) set search_path = public, pg_temp;
alter function public.tbb_p7_has_feature(text) set search_path = public, pg_temp;
revoke execute on function public.tbb_p7_approved(), public.tbb_p7_admin(), public.tbb_p7_profile_roles(uuid), public.tbb_p7_has_feature(text) from anon;
revoke insert, update, delete, truncate, references, trigger on public.tbb_discord_members, public.tbb_discord_wallet from anon, authenticated;
-- Do not allow a public bucket configuration to survive a prior setup.
update storage.buckets set public=false where id='tbb-dreambook';
commit;
