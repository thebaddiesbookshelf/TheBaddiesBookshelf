-- PHASE 10: REVIEW AND APPLY ONLY AFTER VERIFIED BACKUP.
-- Based on the actual production schema/functions inspected Dec 22, 2026.
-- Existing member RPC, historical records, score rules, season dates unchanged.
begin;
alter table public.tbb_brl_log_audit
  drop constraint tbb_brl_log_audit_action_check;
alter table public.tbb_brl_log_audit
  add constraint tbb_brl_log_audit_action_check
  check (action in ('correction','void','restore','review','admin_submission'));

-- HQ can list in-progress attempts for a selected linked active Baddie. The
-- normal member-only attempt endpoint remains unchanged.
create or replace function public.tbb_brl_admin_open_attempts(p_roster_id uuid)
returns table(attempt_id uuid, title text, author text, book_format text,
              edition_pages integer, started_on date, attempt_number integer,
              cumulative_pages integer)
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not public.tbb_brl_is_admin() then
    raise exception 'Approved TBB administrator required.';
  end if;
  return query
  select a.id, a.title, a.author, a.book_format, a.amazon_edition_pages,
         a.started_on, a.attempt_number,
         coalesce((select max(l.actual_pages_read)
                 from public.tbb_brl_book_logs l
                 where l.reading_attempt_id=a.id
                 and l.scoring_status in ('accepted','pending')),0)::integer
  from public.tbb_brl_reading_attempts a
  join public.tbb_brl_roster r on r.id=a.roster_id and r.season_id=a.season_id
  join public.tbb_memberships m on m.user_id=r.user_id and m.status='approved'
  where a.roster_id=p_roster_id and r.participation_status='active'
    and r.season_id='fc50e0c9-49dc-48a9-bbb0-bacb0a0507c1'::uuid
    and a.status='in_progress'
  order by a.title, a.attempt_number;
end;
$$;
revoke all on function public.tbb_brl_admin_open_attempts(uuid) from public, anon, authenticated;
grant execute on function public.tbb_brl_admin_open_attempts(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.tbb_brl_admin_submit_book(p_roster_id uuid, p_title text, p_author text, p_reading_status text, p_book_format text, p_amazon_edition_pages integer, p_actual_pages_read integer, p_started_on date, p_reason text, p_finished_local timestamp without time zone DEFAULT NULL::timestamp without time zone, p_rating numeric DEFAULT NULL::numeric, p_certification_accepted boolean DEFAULT false, p_reading_attempt_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(log_id uuid, newly_reported_pages integer, awarded_pages integer, daily_eligible_total integer, local_scoring_date date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_roster public.tbb_brl_roster%rowtype;
  v_season public.tbb_brl_seasons%rowtype;
  v_attempt public.tbb_brl_reading_attempts%rowtype;

  v_now timestamptz;
  v_local_date date;
  v_title text;
  v_author text;

  v_previous_pages integer := 0;
  v_daily_pages integer := 0;
  v_delta integer;
  v_award integer;
  v_log_id uuid;
  v_finished_at timestamptz;
  v_reason text;
begin
  if auth.uid() is null
     or not public.tbb_brl_is_admin() then
    raise exception 'Approved TBB administrator required.';
  end if;

  v_reason := btrim(coalesce(p_reason, ''));
  if length(v_reason) not between 10 and 500 then
    raise exception 'Administrative reason must contain 10–500 characters.';
  end if;

  -- Serialize against the existing member submission and correction functions.
  select *
  into v_roster
  from public.tbb_brl_roster
  where id = p_roster_id
  for update;

  if not found
     or v_roster.user_id is null
     or v_roster.participation_status <> 'active' then
    raise exception 'Active linked BRL roster required.';
  end if;
  -- Existing member submission requires approved membership. The target must
  -- meet that same condition; the authenticated actor stays the actual admin.
  if not exists (
    select 1 from public.tbb_memberships m
    where m.user_id = v_roster.user_id and m.status = 'approved'
  ) then
    raise exception 'Selected Baddie must have an approved account.';
  end if;


  if v_roster.confirmed_timezone is null
     or v_roster.timezone_confirmed_at is null then
    raise exception 'Confirm your time zone first.';
  end if;

  v_now := clock_timestamp();
  v_finished_at := p_finished_local at time zone v_roster.confirmed_timezone;

  v_local_date := (
    v_now at time zone v_roster.confirmed_timezone
  )::date;

  select *
  into v_season
  from public.tbb_brl_seasons
  where id = v_roster.season_id;

  if not found
     or v_season.id <> 'fc50e0c9-49dc-48a9-bbb0-bacb0a0507c1'::uuid
     or v_season.status <> 'active'
     or v_local_date < v_season.starts_on
     or v_local_date > v_season.ends_on then
    raise exception 'This season is not accepting reports.';
  end if;

  v_title := btrim(coalesce(p_title, ''));
  v_author := btrim(coalesce(p_author, ''));

  if length(v_title) not between 1 and 300
     or length(v_author) not between 1 and 250 then
    raise exception 'Enter a valid title and author.';
  end if;

  if p_reading_status is null
     or p_reading_status not in (
       'completed', 'partial', 'dnf'
     ) then
    raise exception 'Invalid reading status.';
  end if;

  if p_book_format is null
     or p_book_format not in (
       'physical', 'ebook', 'audiobook'
     ) then
    raise exception 'Invalid book format.';
  end if;

  if p_amazon_edition_pages is null
     or p_amazon_edition_pages <= 0
     or p_actual_pages_read is null
     or p_actual_pages_read <= 0
     or p_actual_pages_read > p_amazon_edition_pages then
    raise exception 'Check your edition and page counts.';
  end if;

  if p_started_on is null
     or p_started_on > v_local_date then
    raise exception 'Enter a valid reading start date.';
  end if;

  if p_rating is not null
     and (p_rating < 0 or p_rating > 5) then
    raise exception 'Rating must be between 0 and 5.';
  end if;

  if p_certification_accepted is distinct from true then
    raise exception 'You must certify your report.';
  end if;

  if p_reading_status = 'completed' then
    if v_finished_at is null
       or v_finished_at > v_now
       or v_finished_at < v_now - interval '72 hours' then
      raise exception
        'Completed books must be reported within 72 hours.';
    end if;

    if (
      v_finished_at at time zone
      v_roster.confirmed_timezone
    )::date < p_started_on then
      raise exception 'Finish date precedes start date.';
    end if;
  elsif v_finished_at is not null then
    raise exception
      'Only completed books can have a finish timestamp.';
  end if;

  -- A selected attempt must belong to this exact
  -- roster and season.
  if p_reading_attempt_id is not null then

    select *
    into v_attempt
    from public.tbb_brl_reading_attempts a
    where a.id = p_reading_attempt_id
      and a.roster_id = v_roster.id
      and a.season_id = v_roster.season_id
    for update;

    if not found then
      raise exception 'Reading attempt not found.';
    end if;

  else

    -- Automatic selection is permitted only for
    -- the original reading attempt.
    select *
    into v_attempt
    from public.tbb_brl_reading_attempts a
    where a.roster_id = v_roster.id
      and a.season_id = v_roster.season_id
      and a.attempt_number = 1
      and lower(btrim(a.title)) = lower(v_title)
      and lower(btrim(a.author)) = lower(v_author)
    for update;

    if not found then

      -- First-ever attempt for this title.
      insert into public.tbb_brl_reading_attempts (
        season_id,
        roster_id,
        title,
        author,
        book_format,
        amazon_edition_pages,
        started_on,
        attempt_number,
        status
      )
      values (
        v_roster.season_id,
        v_roster.id,
        v_title,
        v_author,
        p_book_format,
        p_amazon_edition_pages,
        p_started_on,
        1,
        'in_progress'
      )
      returning * into v_attempt;

    end if;
  end if;

  if v_attempt.status <> 'in_progress' then
    raise exception
      'This reading attempt is closed.';
  end if;

  if lower(btrim(v_attempt.title)) <> lower(v_title)
     or lower(btrim(v_attempt.author)) <> lower(v_author) then
    raise exception
      'The selected attempt belongs to a different book.';
  end if;

  if v_attempt.book_format <> p_book_format
     or v_attempt.amazon_edition_pages
          <> p_amazon_edition_pages then
    raise exception
      'The selected attempt has a different edition or format.';
  end if;

  -- For an approved reread, the inherited start date
  -- is only a placeholder until the first report.
  -- Establish its real date on that first submission.
  select coalesce(max(l.actual_pages_read), 0)
  into v_previous_pages
  from public.tbb_brl_book_logs l
  where l.reading_attempt_id = v_attempt.id
    and l.scoring_status in ('accepted', 'pending');

  if v_attempt.attempt_number > 1 then

    if v_attempt.reread_approved_by is null
       or v_attempt.reread_approved_at is null then
      raise exception 'Reread approval is missing.';
    end if;

    if v_previous_pages = 0 then
      -- Reread must not start before the approval.
      if p_started_on < (
        v_attempt.reread_approved_at at time zone
        v_roster.confirmed_timezone
      )::date then
        raise exception
          'Reread start date cannot precede approval.';
      end if;

      update public.tbb_brl_reading_attempts
      set started_on = p_started_on,
          updated_at = now()
      where id = v_attempt.id;

    elsif v_attempt.started_on <> p_started_on then
      raise exception
        'Continuing reports must keep the same start date.';
    end if;

  elsif v_attempt.started_on <> p_started_on then
    raise exception
      'Continuing reports must keep the same start date.';
  end if;

  if p_actual_pages_read <= v_previous_pages then
    raise exception
      'Cumulative pages must exceed the previous report.';
  end if;

  v_delta := p_actual_pages_read - v_previous_pages;

  -- Daily scoring uses the Baddie's confirmed
  -- time zone and the server submission timestamp.
  select d.eligible_pages
  into v_daily_pages
  from public.tbb_brl_log_daily_pages d
  where d.season_id = v_roster.season_id
    and d.roster_id = v_roster.id
    and d.local_submission_date = v_local_date
  for update;

  v_daily_pages := coalesce(v_daily_pages, 0);

  v_award := least(
    v_delta,
    greatest(0, 1000 - v_daily_pages)
  );

  insert into public.tbb_brl_book_logs (
    season_id,
    roster_id,
    user_id,
    team_id,
    title,
    author,
    reading_status,
    book_format,
    amazon_edition_pages,
    actual_pages_read,
    started_on,
    finished_at,
    rating,
    certification_accepted,
    submitted_at,
    submission_timezone,
    submission_local_date,
    eligible_pages,
    scoring_status,
    book_tracking_key,
    reading_attempt_id
  )
  values (
    v_roster.season_id,
    v_roster.id,
    v_roster.user_id,
    v_roster.team_id,
    v_title,
    v_author,
    p_reading_status,
    p_book_format,
    p_amazon_edition_pages,
    p_actual_pages_read,
    p_started_on,
    v_finished_at,
    p_rating,
    true,
    v_now,
    v_roster.confirmed_timezone,
    v_local_date,
    v_award,
    'accepted',
    v_attempt.id,
    v_attempt.id
  )
  returning id into v_log_id;

  insert into public.tbb_brl_log_daily_pages (
    season_id,
    roster_id,
    local_submission_date,
    eligible_pages
  )
  values (
    v_roster.season_id,
    v_roster.id,
    v_local_date,
    v_award
  )
  on conflict (
    season_id,
    roster_id,
    local_submission_date
  )
  do update
  set eligible_pages =
        public.tbb_brl_log_daily_pages.eligible_pages
        + excluded.eligible_pages,
      updated_at = now();

  if p_reading_status in ('completed', 'dnf') then
    update public.tbb_brl_reading_attempts
    set status = p_reading_status,
        updated_at = now()
    where id = v_attempt.id;
  end if;

  -- Record the real authenticated admin and log's true participant. A failure
  -- here rolls the submission and scoring back together.
  insert into public.tbb_brl_log_audit (
    log_id, actor_user_id, action, reason, before_data, after_data
  )
  select l.id, auth.uid(), 'admin_submission', v_reason, null, to_jsonb(l)
  from public.tbb_brl_book_logs l where l.id = v_log_id;

  return query
  select
    v_log_id,
    v_delta,
    v_award,
    v_daily_pages + v_award,
    v_local_date;
end;
$function$;

revoke all on function public.tbb_brl_admin_submit_book(uuid,text,text,text,text,integer,integer,date,text,timestamp without time zone,numeric,boolean,uuid) from public, anon, authenticated;
grant execute on function public.tbb_brl_admin_submit_book(uuid,text,text,text,text,integer,integer,date,text,timestamp without time zone,numeric,boolean,uuid) to authenticated;

commit;
