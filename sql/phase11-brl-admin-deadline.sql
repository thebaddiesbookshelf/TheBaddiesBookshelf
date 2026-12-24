-- Phase 11B: Separate member and administrative deadlines.
BEGIN;

DO $migration$
DECLARE
    member_def text;
    admin_def text;
    updated_def text;
BEGIN
    member_def := pg_get_functiondef(
        'public.tbb_brl_submit_book(uuid,text,text,text,text,integer,integer,date,timestamp with time zone,numeric,boolean,uuid)'::regprocedure
    );

    updated_def := replace(
        member_def,
        'or v_local_date > v_season.ends_on then',
        'or (v_season.id = ''fc50e0c9-49dc-48a9-bbb0-bacb0a0507c1''::uuid and v_now >= timestamptz ''2026-12-31 06:00:00+00'')
         or (v_season.id <> ''fc50e0c9-49dc-48a9-bbb0-bacb0a0507c1''::uuid and v_local_date > v_season.ends_on) then'
    );

    IF updated_def = member_def THEN
        RAISE EXCEPTION 'Member deadline replacement failed.';
    END IF;

    EXECUTE updated_def;

    admin_def := pg_get_functiondef(
        'public.tbb_brl_admin_submit_book(uuid,text,text,text,text,integer,integer,date,text,timestamp without time zone,numeric,boolean,uuid)'::regprocedure
    );

    updated_def := replace(
        admin_def,
        'or v_local_date > v_season.ends_on then',
        'then'
    );

    IF updated_def = admin_def THEN
        RAISE EXCEPTION 'Admin season deadline replacement failed.';
    END IF;

    IF position(
        'or v_finished_at < v_now - interval ''72 hours''' in updated_def
    ) = 0 THEN
        RAISE EXCEPTION 'Admin 72-hour restriction not found.';
    END IF;

    updated_def := replace(
        updated_def,
        'or v_finished_at < v_now - interval ''72 hours''',
        ''
    );

    updated_def := replace(
        updated_def,
        'Completed books must be reported within 72 hours.',
        'Enter a valid finish timestamp that is not in the future.'
    );

    EXECUTE updated_def;
END;
$migration$;

COMMIT;