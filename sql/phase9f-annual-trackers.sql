-- Phase 09F: execute ONLY in Phase 10, after the staged 09D audit and required base schema.
-- Adds new private tables; no existing reading entries, Dreambooks or wallet balances are modified.
begin;
create or replace function public.tbb_p9f_approved() returns boolean
language sql stable security definer set search_path=public,pg_temp as
$$select auth.uid() is not null and exists(select 1 from public.tbb_memberships where user_id=auth.uid() and status='approved')$$;
create or replace function public.tbb_p9f_admin() returns boolean
language sql stable security definer set search_path=public,pg_temp as
$$select public.tbb_p9f_approved() and exists(select 1 from public.tbb_user_roles where user_id=auth.uid() and role='admin')$$;
revoke all on function public.tbb_p9f_approved(),public.tbb_p9f_admin() from public,anon;
grant execute on function public.tbb_p9f_approved(),public.tbb_p9f_admin() to authenticated;
create table public.tbb_annual_reads(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 edition integer not null default 2027 check(edition=2027),
 title text not null check(length(trim(title)) between 1 and 500),
 author text not null check(length(trim(author)) between 1 and 300),
 format text not null check(format in ('Physical','Ebook','Audiobook','Other')),
 finished_on date not null check(finished_on between date '2027-01-01' and date '2027-12-31'),
 rating numeric(2,1) check(rating between 0 and 5),
 owned_before boolean not null default false,
 genre text not null default '' check(length(genre)<=150),
 notes text not null default '' check(length(notes)<=2000),
 source_entry_id uuid,
 created_at timestamptz not null default now(),
 unique(user_id,edition,id),unique(user_id,edition,source_entry_id)
);
create table public.tbb_annual_enrollment(
 user_id uuid not null references auth.users(id) on delete cascade,
 edition integer not null default 2027 check(edition=2027),
 track text not null check(track in ('recs','az-titles','az-authors','tropes','rainbow','borders','27-prompts','zodiac','owned','bucket')),
 active boolean not null default true,
 primary key(user_id,edition,track)
);
create table public.tbb_annual_prompt_config(
 edition integer not null default 2027 check(edition=2027),
 slot integer not null check(slot between 1 and 27),
 label text not null default '' check(length(label)<=500),
 published boolean not null default false,
 primary key(edition,slot),
 check(not published or length(trim(label))>0)
);
insert into public.tbb_annual_prompt_config(edition,slot) select 2027,i from generate_series(1,27)i;
create table public.tbb_annual_entries(
 user_id uuid not null references auth.users(id) on delete cascade,
 edition integer not null default 2027 check(edition=2027),
 track text not null,
 slot integer not null check(slot between 1 and case track when 'recs' then 12 when 'az-titles' then 26 when 'az-authors' then 26 when 'tropes' then 35 when 'rainbow' then 20 when 'borders' then 20 when '27-prompts' then 27 when 'zodiac' then 12 when 'bucket' then 25 else 0 end),
 read_id uuid,
 personal_text text not null default '' check(length(personal_text)<=500),
 aux_text text not null default '' check(length(aux_text)<=500),
 done boolean not null default false,
 updated_at timestamptz not null default now(),
 primary key(user_id,edition,track,slot),
 foreign key(user_id,edition,read_id) references public.tbb_annual_reads(user_id,edition,id) on delete cascade,
 check(case when track='bucket' then read_id is null and length(trim(personal_text))>0 else done=(read_id is not null) end)
);
-- Distinct people and countries, case/space normalized.
create unique index tbb_annual_recs_person on public.tbb_annual_entries(user_id,edition,lower(regexp_replace(trim(personal_text),'[[:space:]]+',' ','g'))) where track='recs';
create unique index tbb_annual_borders_country on public.tbb_annual_entries(user_id,edition,lower(regexp_replace(trim(personal_text),'[[:space:]]+',' ','g'))) where track='borders';
-- Lock the exact prompt's definition after someone has used it.
create or replace function public.tbb_p9f_prompt_guard() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if exists(select 1 from public.tbb_annual_entries e where e.edition=old.edition and e.track='27-prompts' and e.slot=old.slot)
   and (new.label is distinct from old.label or new.published is distinct from old.published) then
   raise exception 'Prompt already in use. Review existing progress before changing it.';
 end if;
 return new;
end $$;
create trigger tbb_p9f_prompt_guard before update on public.tbb_annual_prompt_config for each row execute function public.tbb_p9f_prompt_guard();
-- Verify the reading is still in 2027, not future-dated, and imported sources really belong to the same account.
create or replace function public.tbb_p9f_read_guard() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.finished_on>(now() at time zone 'America/Chicago')::date then raise exception 'Finish date cannot be in the future'; end if;
 if new.source_entry_id is not null and not exists(select 1 from public.tbb_bookshelf_entries b where b.id=new.source_entry_id and b.user_id=new.user_id and b.reading_status='finished' and b.finished_at::date between date '2027-01-01' and date '2027-12-31') then raise exception 'My Library reading is not eligible or not owned by you'; end if;
 -- Re-evaluate A-Z assignments rather than silently changing a completed letter.
 if tg_op='UPDATE' and exists(select 1 from public.tbb_annual_entries e where e.user_id=old.user_id and e.edition=old.edition and e.read_id=old.id and (
 (e.track='az-titles' and upper(left(regexp_replace(regexp_replace(trim(new.title),'^[^[:alnum:]]+',''),'^(a|an|the)[[:space:]]+','','i'),1))<>chr(64+e.slot))
 or (e.track='az-authors' and upper(left(trim(new.author),1))<>chr(64+e.slot) and upper(left(regexp_replace(trim(new.author),'^.*[[:space:]]+',''),1))<>chr(64+e.slot)))) then
 raise exception 'Clear affected A–Z assignments before changing the title or author';
 end if;
 return new;
end $$;
create trigger tbb_p9f_read_guard before insert or update on public.tbb_annual_reads for each row execute function public.tbb_p9f_read_guard();
create or replace function public.tbb_p9f_entry_guard() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.tbb_annual_reads%rowtype; letter text:=chr(64+new.slot);
begin
 if (now() at time zone 'America/Chicago')::date<date '2027-01-01' then raise exception 'Tracker opens January 1, 2027';end if;
 if new.track='27-prompts' and not exists(select 1 from public.tbb_annual_prompt_config where edition=new.edition and slot=new.slot and published and length(trim(label))>0) then raise exception 'Prompt not published'; end if;
 if new.track='recs' and (length(trim(new.personal_text))=0 or length(trim(new.aux_text))=0) then raise exception 'Enter the friend and book recommendation';end if;
 if new.track='borders' and (length(trim(new.personal_text))=0 or new.aux_text not in ('setting','author')) then raise exception 'Enter the country and qualification';end if;
 if new.read_id is not null then
  select * into r from public.tbb_annual_reads where user_id=new.user_id and edition=new.edition and id=new.read_id;
  if not found then raise exception 'Choose your own eligible reading';end if;
  if new.track='az-titles' and upper(left(regexp_replace(regexp_replace(trim(r.title),'^[^[:alnum:]]+',''),'^(a|an|the)[[:space:]]+','','i'),1))<>letter then raise exception 'Book title does not qualify for this letter';end if;
  if new.track='az-authors' and upper(left(trim(r.author),1))<>letter and upper(left(regexp_replace(trim(r.author),'^.*[[:space:]]+',''),1))<>letter then raise exception 'Author does not qualify for this letter';end if;
 end if;
 new.updated_at:=now();return new;
end $$;
create trigger tbb_p9f_entry_guard before insert or update on public.tbb_annual_entries for each row execute function public.tbb_p9f_entry_guard();
revoke all on function public.tbb_p9f_prompt_guard(),public.tbb_p9f_read_guard(),public.tbb_p9f_entry_guard() from public,anon,authenticated;
do $$declare t text;begin
 foreach t in array array['tbb_annual_reads','tbb_annual_enrollment','tbb_annual_entries'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  execute format('create policy p9f_owner on public.%I for all to authenticated using(public.tbb_p9f_approved() and user_id=auth.uid()) with check(public.tbb_p9f_approved() and user_id=auth.uid())',t);
 end loop;
end $$;
alter table public.tbb_annual_prompt_config enable row level security;
revoke all on public.tbb_annual_prompt_config from public,anon,authenticated;
grant select on public.tbb_annual_prompt_config to authenticated;
grant update(label,published) on public.tbb_annual_prompt_config to authenticated;
create policy p9f_prompt_read on public.tbb_annual_prompt_config for select to authenticated using(public.tbb_p9f_approved() and (published or public.tbb_p9f_admin()));
create policy p9f_prompt_admin on public.tbb_annual_prompt_config for update to authenticated using(public.tbb_p9f_admin()) with check(public.tbb_p9f_admin());
-- January Bingo is a separately approved option, not a migration of the legacy Bingo data.
create table public.tbb_january_bingo_config(
 id integer primary key check(id=1),
 published boolean not null default false,
 free_center boolean not null default false,
 check(not published or free_center)
);
insert into public.tbb_january_bingo_config(id) values(1);
create table public.tbb_january_bingo_entries(
 user_id uuid not null references auth.users(id) on delete cascade,
 slot integer not null check(slot between 1 and 25 and slot<>13),
 title text not null default '' check(length(title)<=500),
 author text not null default '' check(length(author)<=300),
 note text not null default '' check(length(note)<=2000),
 completed_on date not null check(completed_on between date '2027-01-01' and date '2027-01-31'),
 primary key(user_id,slot)
);
create or replace function public.tbb_p9f_bingo_guard() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from public.tbb_january_bingo_config where id=1 and published and free_center) then raise exception 'January Bingo has not been published';end if;
 if (now() at time zone 'America/Chicago')::date not between date '2027-01-01' and date '2027-01-31' or new.completed_on>(now() at time zone 'America/Chicago')::date then raise exception 'January Bingo logging is open only during January 2027';end if;
 if new.slot in (1,3,5,7,9,11,14,17,20,22) and (length(trim(new.title))=0 or length(trim(new.author))=0) then raise exception 'Enter book title and author';end if;
 return new;
end $$;
create trigger tbb_p9f_bingo_guard before insert or update on public.tbb_january_bingo_entries for each row execute function public.tbb_p9f_bingo_guard();
revoke all on function public.tbb_p9f_bingo_guard() from public,anon,authenticated;
alter table public.tbb_january_bingo_config enable row level security;
alter table public.tbb_january_bingo_entries enable row level security;
revoke all on public.tbb_january_bingo_config,public.tbb_january_bingo_entries from public,anon,authenticated;
grant select on public.tbb_january_bingo_config to authenticated;
grant update(published,free_center) on public.tbb_january_bingo_config to authenticated;
grant select,insert,update,delete on public.tbb_january_bingo_entries to authenticated;
create policy p9f_bingo_config_read on public.tbb_january_bingo_config for select to authenticated using(public.tbb_p9f_approved());
create policy p9f_bingo_config_hq on public.tbb_january_bingo_config for update to authenticated using(public.tbb_p9f_admin()) with check(public.tbb_p9f_admin());
create policy p9f_bingo_owner_read on public.tbb_january_bingo_entries for select to authenticated using(public.tbb_p9f_approved() and user_id=auth.uid());
create policy p9f_bingo_owner_insert on public.tbb_january_bingo_entries for insert to authenticated with check(public.tbb_p9f_approved() and user_id=auth.uid());
create policy p9f_bingo_owner_update on public.tbb_january_bingo_entries for update to authenticated using(public.tbb_p9f_approved() and user_id=auth.uid()) with check(public.tbb_p9f_approved() and user_id=auth.uid());
create policy p9f_bingo_owner_delete on public.tbb_january_bingo_entries for delete to authenticated using(public.tbb_p9f_approved() and user_id=auth.uid() and (now() at time zone 'America/Chicago')::date between date '2027-01-01' and date '2027-01-31' and exists(select 1 from public.tbb_january_bingo_config where id=1 and published));
commit;
