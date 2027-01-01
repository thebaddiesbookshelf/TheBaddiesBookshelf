-- TBB 27 in '27: personal prompts can be completed without an attached Reading Log entry.
-- Run after phase12-january-activity-repair.sql. Preserves all existing progress, RLS,
-- ownership, foreign keys, and the annual launch guard. Safe to rerun.
BEGIN;
DO $$
DECLARE old_name text; matching integer;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid='public.tbb_annual_entries'::regclass
      AND conname='tbb_annual_entries_personal_completion_check') THEN
   SELECT count(*), min(conname::text)
   INTO matching, old_name
   FROM pg_constraint
   WHERE conrelid='public.tbb_annual_entries'::regclass AND contype='c'
     AND regexp_replace(lower(pg_get_constraintdef(oid)), '[[:space:]()]', '', 'g') LIKE '%done=read_idisnotnull%'
     AND lower(pg_get_constraintdef(oid)) LIKE '%bucket%'
     AND lower(pg_get_constraintdef(oid)) LIKE '%personal_text%';
   IF matching<>1 THEN
      RAISE EXCEPTION 'Expected exactly one original annual completion check; found %. No changes made.',matching;
   END IF;
   EXECUTE format('ALTER TABLE public.tbb_annual_entries DROP CONSTRAINT %I', old_name);
   -- Existing empty drafts remain valid; the installed entry guard disallows new empty
   -- personal entries. Other tracker completion rules are preserved exactly.
   ALTER TABLE public.tbb_annual_entries
   ADD CONSTRAINT tbb_annual_entries_personal_completion_check CHECK (
      CASE WHEN track='bucket' THEN read_id IS NULL AND length(trim(personal_text))>0
           WHEN track='27-prompts' THEN NOT done OR length(trim(personal_text))>0 OR read_id IS NOT NULL
           ELSE done=(read_id IS NOT NULL) END
   );
 END IF;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
SELECT EXISTS (
  SELECT 1 FROM pg_constraint WHERE conrelid='public.tbb_annual_entries'::regclass
  AND conname='tbb_annual_entries_personal_completion_check' AND convalidated
) AS personal_prompt_completion_ready;
