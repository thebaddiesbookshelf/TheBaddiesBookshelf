begin;
create table if not exists public.tbb_alphabet_entries (
 month date not null, round integer not null check(round>0), letter text not null check(letter ~ '^[A-Z]$'), user_id uuid not null references auth.users(id), claimant_name text not null, title text not null, author text not null, book_key text not null, cover text, reading_date date not null, claimed_at timestamptz not null default now(), completed_at timestamptz, primary key(month,round,letter), unique(month,book_key));
alter table public.tbb_alphabet_entries enable row level security;
revoke all on public.tbb_alphabet_entries from anon, authenticated;
grant select on public.tbb_alphabet_entries to authenticated;
drop policy if exists alphabet_read on public.tbb_alphabet_entries;
create policy alphabet_read on public.tbb_alphabet_entries for select to authenticated using (exists(select 1 from public.tbb_memberships m where m.user_id=auth.uid() and m.status='approved'));
create or replace function public.tbb_alphabet_action(p_action text,p_round integer,p_letter text,p_title text default '',p_author text default '',p_cover text default '',p_reading_date date default null) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid:=auth.uid(); mon date:=date_trunc('month',now() at time zone 'America/Chicago')::date; r integer; n integer; nm text; k text; l text; admin boolean;
begin
 if u is null or not exists(select 1 from public.tbb_memberships where user_id=u and status='approved') then raise exception 'Approved membership required'; end if;
 if mon < date '2027-01-01' then raise exception 'Opens January 1, 2027'; end if;
 perform pg_advisory_xact_lock(hashtext('tbb_alphabet_'||mon::text));
 select coalesce(max(round),1) into r from public.tbb_alphabet_entries where month=mon;
 select count(*) into n from public.tbb_alphabet_entries where month=mon and round=r and completed_at is not null;
 if n=26 then r:=r+1; end if;
 if p_round<>r or p_letter !~ '^[A-Z]$' then raise exception 'Board changed; refresh and try again'; end if;
 select exists(select 1 from public.tbb_user_roles where user_id=u and role='admin') into admin;
 if p_action='claim' then
  if length(trim(p_title))=0 or length(trim(p_author))=0 or length(p_title)>500 or length(p_author)>300 then raise exception 'Enter title and author'; end if;
  l:=upper(left(regexp_replace(regexp_replace(trim(p_title),'^[^[:alnum:]]+',''),'^(a|an|the)[[:space:]]+','','i'),1));
  if l<>p_letter then raise exception 'Title must match letter (ignore A, An, The)'; end if;
  if p_reading_date is null or p_reading_date<mon or p_reading_date>=mon+interval '1 month' or p_reading_date>(now() at time zone 'America/Chicago')::date then raise exception 'Enter a start or finish date in this month, not in the future'; end if;
  if coalesce(p_cover,'')<>'' and (p_cover !~ '^https://' or length(p_cover)>2000) then raise exception 'Use an HTTPS cover URL'; end if;
  k:=regexp_replace(lower(trim(p_title)),'[^[:alnum:]]','','g')||':'||regexp_replace(lower(trim(p_author)),'[^[:alnum:]]','','g');
  select display_name into nm from public.tbb_profiles where user_id=u;
  insert into public.tbb_alphabet_entries(month,round,letter,user_id,claimant_name,title,author,book_key,cover,reading_date) values(mon,r,p_letter,u,coalesce(nullif(nm,''),'A Baddie'),trim(p_title),trim(p_author),k,nullif(p_cover,''),p_reading_date);
 elsif p_action='release' then
  delete from public.tbb_alphabet_entries where month=mon and round=r and letter=p_letter and completed_at is null and (user_id=u or admin); if not found then raise exception 'Claim not available to release'; end if;
 elsif p_action='complete' then
  update public.tbb_alphabet_entries set completed_at=now() where month=mon and round=r and letter=p_letter and completed_at is null and (user_id=u or admin); if not found then raise exception 'Claim not available to complete'; end if;
 else raise exception 'Invalid action'; end if;
end $$;
revoke all on function public.tbb_alphabet_action(text,integer,text,text,text,text,date) from public;
grant execute on function public.tbb_alphabet_action(text,integer,text,text,text,text,date) to authenticated;
update public.tbb_activities set destination_url='alphabet-affair.html',description='Claim a letter, read together and unlock unlimited community rounds.' where title='The Alphabet Affair™';
commit;
