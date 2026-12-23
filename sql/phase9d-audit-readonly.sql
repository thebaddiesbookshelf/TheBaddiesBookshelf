-- Read-only inspection; run during Phase 10, not now.
select schemaname,tablename,rowsecurity from pg_tables where schemaname='public' and tablename like 'tbb_%' order by tablename;
select schemaname,tablename,policyname,roles,cmd,qual,with_check from pg_policies where (schemaname='public' and tablename like 'tbb_%') or (schemaname='storage' and tablename='objects') order by schemaname,tablename,policyname;
select table_name,grantee,privilege_type from information_schema.role_table_grants where table_schema='public' and table_name like 'tbb_%' and grantee in ('anon','authenticated','PUBLIC') order by table_name,grantee,privilege_type;
select id,public,file_size_limit,allowed_mime_types from storage.buckets;
