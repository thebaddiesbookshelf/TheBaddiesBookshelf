-- Connect staff age verification to existing Commons access rules.
-- No member is automatically verified and no existing content is modified.
BEGIN;
CREATE OR REPLACE FUNCTION public.tbb_rd_search_members_verified(p_search text DEFAULT '')
RETURNS TABLE(user_id uuid, display_name text, username text, role_keys text[],
              verified_age_group text, declared_age_group text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.tbb_rd_is_admin() THEN
        RAISE EXCEPTION 'Administrator access required.';
    END IF;
    RETURN QUERY
    SELECT p.user_id,p.display_name::text,p.username::text,
        ARRAY(
            SELECT e.role_key FROM public.tbb_rd_effective_roles e
            WHERE e.user_id=p.user_id AND e.role_key NOT IN ('adult','junior')
            UNION
            SELECT a.age_group::text WHERE a.age_group IN ('adult','junior')
            ORDER BY 1
        ),
        COALESCE(a.age_group::text,'unverified'),a.declared_age_group::text
    FROM public.tbb_profiles p
    JOIN public.tbb_memberships m ON m.user_id=p.user_id
    LEFT JOIN public.tbb_member_age_groups a ON a.user_id=p.user_id
    WHERE m.status='approved'
      AND (COALESCE(p.display_name,'') ILIKE '%'||COALESCE(p_search,'')||'%'
           OR COALESCE(p.username,'') ILIKE '%'||COALESCE(p_search,'')||'%')
    ORDER BY p.display_name,p.user_id LIMIT 50;
END;
$$;

CREATE OR REPLACE FUNCTION public.tbb_rd_list_roles_verified()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.tbb_rd_is_admin() THEN
        RAISE EXCEPTION 'Administrator access required.';
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(to_jsonb(r) ORDER BY r.display_order,r.label)
        FROM (
            SELECT c.*,CASE WHEN c.role_key IN ('adult','junior') THEN (
                SELECT count(DISTINCT a.user_id)
                FROM public.tbb_member_age_groups a
                JOIN public.tbb_memberships m ON m.user_id=a.user_id
                WHERE a.age_group=c.role_key AND m.status='approved'
            ) ELSE (
                SELECT count(*) FROM public.tbb_rd_effective_roles e
                WHERE e.role_key=c.role_key
            ) END AS member_count
            FROM public.tbb_role_catalog c
        ) r
    ),'[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.tbb_rd_set_age_role(
    p_user_id uuid,p_role_key text,p_add boolean,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    old_group text;
    new_group text;
BEGIN
    IF NOT public.tbb_rd_is_admin() THEN
        RAISE EXCEPTION 'Administrator access required.';
    END IF;
    IF p_role_key IS NULL OR p_role_key NOT IN ('adult','junior') OR p_add IS NULL THEN
        RAISE EXCEPTION 'Choose a valid age-group role.';
    END IF;
    IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN
        RAISE EXCEPTION 'An administrative verification reason is required.';
    END IF;

    PERFORM 1 FROM public.tbb_memberships
    WHERE user_id=p_user_id AND status='approved' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Approved Baddie required.'; END IF;

    SELECT a.age_group INTO old_group FROM public.tbb_member_age_groups a
    WHERE a.user_id=p_user_id FOR UPDATE;
    old_group:=COALESCE(old_group,'unverified');

    IF NOT p_add AND old_group<>p_role_key THEN
        RAISE EXCEPTION 'The verified age role has changed. Refresh the member.';
    END IF;
    new_group:=CASE WHEN p_add THEN p_role_key ELSE 'unverified' END;
    IF old_group=new_group THEN RETURN; END IF;

    -- Use the existing privileged verification function; never modify declared age.
    PERFORM public.tbb_admin_set_age_group(p_user_id,new_group);

    -- Also clear previous optional memberships explicitly. The existing trigger
    -- does this as well; repeating an empty delete is harmless.
    DELETE FROM public.tbb_commons_memberships WHERE user_id=p_user_id;

    IF old_group IN ('adult','junior') THEN
        INSERT INTO public.tbb_role_management_audit
            (actor_id,target_user_id,role_key,action,reason)
        VALUES(auth.uid(),p_user_id,old_group,'revoke',btrim(p_reason));
    END IF;
    IF new_group IN ('adult','junior') THEN
        INSERT INTO public.tbb_role_management_audit
            (actor_id,target_user_id,role_key,action,reason)
        VALUES(auth.uid(),p_user_id,new_group,'grant',btrim(p_reason));
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.tbb_rd_search_members_verified(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tbb_rd_list_roles_verified() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tbb_rd_set_age_role(uuid,text,boolean,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_rd_search_members_verified(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_rd_list_roles_verified() TO authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_rd_set_age_role(uuid,text,boolean,text) TO authenticated;

COMMIT;
NOTIFY pgrst,'reload schema';
