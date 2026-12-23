-- READ ONLY: inspect columns, defaults and constraints; no member data is returned.
select table_name,column_name,data_type,is_nullable,column_default from information_schema.columns where table_schema='public' and table_name like 'tbb_brl_%' order by table_name,ordinal_position;
