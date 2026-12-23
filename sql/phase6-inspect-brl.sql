-- READ ONLY: run in Supabase SQL Editor and export results before implementing admin submissions.
select n.nspname as schema_name,p.proname,pg_get_function_identity_arguments(p.oid) as arguments,pg_get_functiondef(p.oid) as definition
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname like 'tbb_brl_%' and p.prokind='f'
order by p.proname;
