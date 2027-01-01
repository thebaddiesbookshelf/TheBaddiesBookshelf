-- TBB January 2027 activity repair. Run once in the existing TBB Supabase SQL Editor.
-- Requires Phase 09F and Phase 11 Package A (individual launch controls).
-- Safe to rerun; no member reading history or progress is deleted.
BEGIN;

-- The existing free center was approved. Keep the legacy config ready for
-- compatibility, but the launch RPC is the only HQ participation switch.
INSERT INTO public.tbb_january_bingo_config(id,published,free_center) VALUES (1,true,true)
ON CONFLICT (id) DO UPDATE SET published=true,free_center=true;

CREATE OR REPLACE FUNCTION public.tbb_p9f_bingo_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE central_today date:=(now() AT TIME ZONE 'America/Chicago')::date;
BEGIN
 -- Permit database-maintenance cascades; approved member participation is still guarded.
 IF TG_OP='DELETE' AND auth.uid() IS NULL THEN RETURN OLD; END IF;
 IF public.tbb_activity_effective_mode('monthly','monthly:bingo')<>'open' THEN
   RAISE EXCEPTION 'January Bingo is read-only or closed by HQ' USING ERRCODE='42501';
 END IF;
 IF central_today NOT BETWEEN date '2027-01-01' AND date '2027-01-31' THEN
   RAISE EXCEPTION 'January Bingo logging is open only during January 2027';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.completed_on>central_today THEN RAISE EXCEPTION 'Completion date cannot be in the future'; END IF;
 IF NEW.slot IN (1,3,5,7,9,11,14,17,20,22) AND (length(trim(NEW.title))=0 OR length(trim(NEW.author))=0) THEN
   RAISE EXCEPTION 'Enter book title and author';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tbb_p9f_bingo_guard ON public.tbb_january_bingo_entries;
CREATE TRIGGER tbb_p9f_bingo_guard BEFORE INSERT OR UPDATE OR DELETE ON public.tbb_january_bingo_entries
FOR EACH ROW EXECUTE FUNCTION public.tbb_p9f_bingo_guard();
REVOKE ALL ON FUNCTION public.tbb_p9f_bingo_guard() FROM PUBLIC,anon,authenticated;
-- Existing owner-only RLS and the launch trigger remain in place.
DROP POLICY IF EXISTS p9f_bingo_owner_delete ON public.tbb_january_bingo_entries;
CREATE POLICY p9f_bingo_owner_delete ON public.tbb_january_bingo_entries FOR DELETE TO authenticated
USING(public.tbb_p9f_approved() AND user_id=auth.uid() AND
(now() AT TIME ZONE 'America/Chicago')::date BETWEEN date '2027-01-01' AND date '2027-01-31');

-- Personal 27 in '27: retain existing title/author/date/ownership protections,
-- replace only the publication requirement with a personal prompt or reading.
create or replace function public.tbb_p9f_entry_guard() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.tbb_annual_reads%rowtype; letter text:=chr(64+new.slot);
begin
 if (now() at time zone 'America/Chicago')::date<date '2027-01-01' then raise exception 'Tracker opens January 1, 2027';end if;
 if new.track='27-prompts' and length(trim(new.personal_text))=0 and new.read_id is null then raise exception 'Enter your own prompt or choose a finished book'; end if;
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

REVOKE ALL ON FUNCTION public.tbb_p9f_entry_guard() FROM PUBLIC,anon,authenticated;

-- Preserve already assigned HQ prompt labels as personal text; never replace
-- a member's own text, nor modify their read_id or completion flag.
UPDATE public.tbb_annual_entries e
SET personal_text = p.label
FROM public.tbb_annual_prompt_config p
WHERE e.track='27-prompts' AND e.edition=p.edition AND e.slot=p.slot
  AND length(trim(e.personal_text))=0 AND length(trim(p.label))>0;

-- Retire December's Frost Bingo from published boards, preserving submissions.
-- Match only non-template legacy Bingo boards whose title contains Frost and
-- whose dates point to December 2026 (or the undated, named Frost board).
UPDATE public.tbb_challenges
SET status='archived'
WHERE challenge_type='bingo' AND is_template=false AND status='published'
  AND title ILIKE '%frost%'
  AND ((start_date >= date '2026-12-01' AND start_date < date '2027-01-01')
    OR (end_date >= date '2026-12-01' AND end_date < date '2027-01-01')
    OR (start_date IS NULL AND end_date IS NULL));

NOTIFY pgrst,'reload schema';
COMMIT;

SELECT public.tbb_activity_launch_status() AS launch_status,
 (SELECT published AND free_center FROM public.tbb_january_bingo_config WHERE id=1) AS bingo_ready,
 (SELECT count(*) FROM public.tbb_challenges WHERE challenge_type='bingo'
   AND status='archived' AND title ILIKE '%frost%') AS archived_frost_boards;
