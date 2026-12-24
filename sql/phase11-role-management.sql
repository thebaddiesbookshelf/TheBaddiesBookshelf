-- TBB Phase 11: Role catalog and management RPCs.
-- Consolidated record of the two migrations applied on December 24, 2026.
-- Already applied to production. Do not rerun as part of routine deployment.
-- Does not assign Founder; that is an explicit, audited HQ operation.
BEGIN;

CREATE TABLE IF NOT EXISTS public.tbb_role_catalog (
    role_key text PRIMARY KEY,
    label text NOT NULL,
    description text NOT NULL DEFAULT '',
    color text NOT NULL DEFAULT '#FF8ACD',
    icon text NOT NULL DEFAULT 'heart',
    protected boolean NOT NULL DEFAULT false,
    active boolean NOT NULL DEFAULT true,
    show_profile boolean NOT NULL DEFAULT true,
    requestable boolean NOT NULL DEFAULT false,
    display_order integer NOT NULL DEFAULT 100,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (char_length(label) BETWEEN 1 AND 80),
    CHECK (color ~ '^#[0-9A-Fa-f]{6}$')
);

INSERT INTO public.tbb_role_catalog
    (role_key, label, color, icon, protected, show_profile, requestable, display_order)
VALUES
    ('founder','Founder','#F5C76A','crown',true,true,false,1),
    ('admin','Admin','#FF65B8','gem',true,true,false,2),
    ('golden_shelf','Golden Shelf','#D4AF37','book-open',true,true,true,3),
    ('team_member','TBB Team Member','#C58AFF','shield',true,true,true,4),
    ('adult','Grown Baddie','#F49BCB','heart',true,false,false,5),
    ('junior','Junior Baddie','#FFB6DA','star',true,false,false,6)
ON CONFLICT (role_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.tbb_custom_role_grants (
    user_id uuid NOT NULL REFERENCES auth.users(id),
    role_key text NOT NULL REFERENCES public.tbb_role_catalog(role_key),
    granted_by uuid REFERENCES auth.users(id),
    granted_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, role_key),
    CHECK (role_key NOT IN ('admin','adult','junior','golden_shelf','team_member'))
);

CREATE UNIQUE INDEX IF NOT EXISTS tbb_single_founder
ON public.tbb_custom_role_grants (role_key) WHERE role_key = 'founder';

CREATE TABLE IF NOT EXISTS public.tbb_role_management_audit (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id uuid NOT NULL,
    target_user_id uuid,
    role_key text NOT NULL,
    action text NOT NULL,
    reason text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tbb_role_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tbb_custom_role_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tbb_role_management_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_role_catalog, public.tbb_custom_role_grants,
    public.tbb_role_management_audit FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tbb_rd_is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.tbb_user_roles r
        JOIN public.tbb_memberships m ON m.user_id = r.user_id
        WHERE r.user_id = auth.uid() AND r.role = 'admin' AND m.status = 'approved'
    );
$$;

CREATE OR REPLACE VIEW public.tbb_rd_effective_roles AS
SELECT user_id, role AS role_key FROM public.tbb_role_grants
UNION
SELECT user_id, 'admin'::text FROM public.tbb_user_roles WHERE role = 'admin'
UNION
SELECT user_id, role_key FROM public.tbb_custom_role_grants
UNION
SELECT user_id, CASE WHEN age_group IN ('junior','adult')
    THEN age_group ELSE declared_age_group END
FROM public.tbb_member_age_groups
WHERE age_group IN ('junior','adult') OR declared_age_group IN ('junior','adult');

REVOKE ALL ON public.tbb_rd_effective_roles FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tbb_rd_list_roles()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.tbb_rd_is_admin() THEN
        RAISE EXCEPTION 'Administrator access required.';
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(to_jsonb(r) ORDER BY r.display_order, r.label)
        FROM (
            SELECT c.*, (
                SELECT count(*) FROM public.tbb_rd_effective_roles e
                WHERE e.role_key = c.role_key
            ) AS member_count
            FROM public.tbb_role_catalog c
        ) r
    ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.tbb_rd_search_members(p_search text DEFAULT '')
RETURNS TABLE (user_id uuid, display_name text, username text, role_keys text[])
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.tbb_rd_is_admin() THEN
        RAISE EXCEPTION 'Administrator access required.';
    END IF;
    RETURN QUERY
    SELECT p.user_id, p.display_name::text, p.username::text,
        ARRAY(SELECT e.role_key FROM public.tbb_rd_effective_roles e
              WHERE e.user_id = p.user_id ORDER BY e.role_key)
    FROM public.tbb_profiles p
    JOIN public.tbb_memberships m ON m.user_id = p.user_id
    WHERE m.status = 'approved'
      AND (COALESCE(p.display_name,'') ILIKE '%' || COALESCE(p_search,'') || '%'
        OR COALESCE(p.username,'') ILIKE '%' || COALESCE(p_search,'') || '%')
    ORDER BY p.display_name,p.user_id LIMIT 50;
END;
$$;

CREATE OR REPLACE FUNCTION public.tbb_rd_set_role(
    p_user_id uuid, p_role_key text, p_add boolean, p_reason text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    v_active boolean;
    v_changed integer;
BEGIN
    IF NOT public.tbb_rd_is_admin() THEN
        RAISE EXCEPTION 'Administrator access required.';
    END IF;
    IF p_add IS NULL OR p_reason IS NULL
       OR length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN
        RAISE EXCEPTION 'An administrative reason is required.';
    END IF;
    PERFORM 1 FROM public.tbb_memberships
    WHERE user_id = p_user_id AND status = 'approved' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Approved Baddie required.'; END IF;

    SELECT active INTO v_active FROM public.tbb_role_catalog
    WHERE role_key = p_role_key FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Role not found.'; END IF;
    IF p_role_key IN ('admin','adult','junior') THEN
        RAISE EXCEPTION 'This role is managed separately.';
    END IF;
    IF p_add AND NOT v_active THEN RAISE EXCEPTION 'This role has been retired.'; END IF;

    IF p_role_key = 'founder' THEN
        IF NOT p_add THEN RAISE EXCEPTION 'Founder is a protected designation.'; END IF;
        IF NOT EXISTS (SELECT 1 FROM public.tbb_user_roles
            WHERE user_id = p_user_id AND role = 'admin') THEN
            RAISE EXCEPTION 'Founder must be an existing administrator.';
        END IF;
        IF EXISTS (SELECT 1 FROM public.tbb_custom_role_grants
            WHERE role_key = 'founder' AND user_id <> p_user_id) THEN
            RAISE EXCEPTION 'Founder has already been assigned.';
        END IF;
    END IF;

    IF p_role_key IN ('golden_shelf','team_member') THEN
        IF p_add THEN
            INSERT INTO public.tbb_role_grants (user_id,role,granted_by)
            SELECT p_user_id,p_role_key,auth.uid()
            WHERE NOT EXISTS (SELECT 1 FROM public.tbb_role_grants
                WHERE user_id = p_user_id AND role = p_role_key)
            ON CONFLICT DO NOTHING;
        ELSE
            DELETE FROM public.tbb_role_grants
            WHERE user_id = p_user_id AND role = p_role_key;
        END IF;
    ELSE
        IF p_add THEN
            INSERT INTO public.tbb_custom_role_grants (user_id,role_key,granted_by)
            VALUES (p_user_id,p_role_key,auth.uid()) ON CONFLICT DO NOTHING;
        ELSE
            DELETE FROM public.tbb_custom_role_grants
            WHERE user_id = p_user_id AND role_key = p_role_key;
        END IF;
    END IF;

    GET DIAGNOSTICS v_changed = ROW_COUNT;
    IF v_changed > 0 THEN
        INSERT INTO public.tbb_role_management_audit
            (actor_id,target_user_id,role_key,action,reason)
        VALUES (auth.uid(), p_user_id, p_role_key,
            CASE WHEN p_add THEN 'grant' ELSE 'revoke' END,btrim(p_reason));
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.tbb_rd_save_role(
    p_role_key text, p_label text, p_description text, p_color text, p_icon text,
    p_show_profile boolean, p_active boolean
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_key text;
BEGIN
    IF NOT public.tbb_rd_is_admin() THEN
        RAISE EXCEPTION 'Administrator access required.';
    END IF;
    IF p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 1 AND 80
       OR p_color IS NULL OR p_color !~ '^#[0-9A-Fa-f]{6}$'
       OR p_icon IS NULL OR p_icon !~ '^[a-z0-9-]{1,40}$'
       OR p_show_profile IS NULL OR p_active IS NULL
       OR length(coalesce(p_description,'')) > 1000 THEN
        RAISE EXCEPTION 'Invalid role details.';
    END IF;
    IF p_role_key IS NULL OR p_role_key = '' THEN
        v_key := 'custom_' || gen_random_uuid()::text;
        INSERT INTO public.tbb_role_catalog
            (role_key,label,description,color,icon,show_profile,active)
        VALUES (v_key,btrim(p_label),coalesce(p_description,''),p_color,p_icon,p_show_profile,p_active);
    ELSE
        v_key := p_role_key;
        UPDATE public.tbb_role_catalog SET
            label = btrim(p_label), description = coalesce(p_description,''),
            color = p_color, icon = p_icon, show_profile = p_show_profile, active = p_active
        WHERE role_key = v_key AND protected = false;
        IF NOT FOUND THEN RAISE EXCEPTION 'Protected or unknown role.'; END IF;
    END IF;
    INSERT INTO public.tbb_role_management_audit (actor_id,role_key,action,reason)
    VALUES (auth.uid(),v_key,
        CASE WHEN p_role_key IS NULL OR p_role_key = '' THEN 'create' ELSE 'update' END,
        'Role catalog updated through HQ.');
    RETURN v_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.tbb_rd_badges(p_user_ids uuid[])
RETURNS TABLE (user_id uuid,role_key text,label text,color text,icon text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT e.user_id,c.role_key,c.label,c.color,c.icon
    FROM public.tbb_rd_effective_roles e
    JOIN public.tbb_role_catalog c ON c.role_key = e.role_key
    JOIN public.tbb_memberships m ON m.user_id = e.user_id
    WHERE cardinality(p_user_ids) BETWEEN 1 AND 100
      AND e.user_id = ANY(p_user_ids)
      AND m.status = 'approved' AND c.active AND c.show_profile
      AND c.role_key NOT IN ('adult','junior')
      AND EXISTS (SELECT 1 FROM public.tbb_memberships
        WHERE user_id = auth.uid() AND status = 'approved')
    ORDER BY c.display_order;
$$;

REVOKE ALL ON FUNCTION public.tbb_rd_is_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tbb_rd_list_roles() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tbb_rd_search_members(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tbb_rd_set_role(uuid,text,boolean,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tbb_rd_save_role(text,text,text,text,text,boolean,boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tbb_rd_badges(uuid[]) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.tbb_rd_list_roles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_rd_search_members(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_rd_set_role(uuid,text,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_rd_save_role(text,text,text,text,text,boolean,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_rd_badges(uuid[]) TO authenticated;

COMMIT;
