-- Display-only Team Studio badges. No role grants, membership changes or access changes.
BEGIN;

CREATE TABLE IF NOT EXISTS public.tbb_team_badge_links (
    member_id uuid PRIMARY KEY REFERENCES public.tbb_team_members(id) ON DELETE CASCADE,
    user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    linked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    linked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tbb_team_badge_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_team_badge_links FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tbb_team_badge_link_get(p_member_id uuid)
RETURNS TABLE(user_id uuid, display_name text, username text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.tbb_rd_is_admin() THEN
        RAISE EXCEPTION 'Administrator access required.';
    END IF;
    RETURN QUERY
    SELECT l.user_id, p.display_name::text, p.username::text
    FROM public.tbb_team_badge_links l
    LEFT JOIN public.tbb_profiles p ON p.user_id = l.user_id
    WHERE l.member_id = p_member_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.tbb_team_badge_link_set(p_member_id uuid, p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.tbb_rd_is_admin() THEN
        RAISE EXCEPTION 'Administrator access required.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.tbb_team_members WHERE id = p_member_id) THEN
        RAISE EXCEPTION 'Save the team listing before linking an account.';
    END IF;
    IF p_user_id IS NULL THEN
        DELETE FROM public.tbb_team_badge_links WHERE member_id = p_member_id;
        RETURN;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.tbb_profiles p JOIN public.tbb_memberships m ON m.user_id=p.user_id
        WHERE p.user_id=p_user_id AND m.status='approved'
    ) THEN
        RAISE EXCEPTION 'Choose an approved Baddie account.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.tbb_team_badge_links WHERE user_id=p_user_id AND member_id<>p_member_id) THEN
        RAISE EXCEPTION 'This account is already linked to another team listing.';
    END IF;
    INSERT INTO public.tbb_team_badge_links(member_id,user_id,linked_by)
    VALUES (p_member_id,p_user_id,auth.uid())
    ON CONFLICT(member_id) DO UPDATE SET user_id=EXCLUDED.user_id,linked_by=auth.uid(),linked_at=now();
END;
$$;
REVOKE ALL ON FUNCTION public.tbb_team_badge_link_get(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tbb_team_badge_link_set(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_team_badge_link_get(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_team_badge_link_set(uuid,uuid) TO authenticated;

-- Keep the same output contract and member-only access used by all existing badge renderers.
-- Once linked, Team Studio controls the six display-only departmental badges.
-- Founder/Admin only come from existing real account roles, never from a card.
CREATE OR REPLACE FUNCTION public.tbb_rd_badges(p_user_ids uuid[])
RETURNS TABLE (user_id uuid,role_key text,label text,color text,icon text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    WITH eligible AS (
        SELECT DISTINCT m.user_id
        FROM public.tbb_memberships m
        WHERE cardinality(p_user_ids) BETWEEN 1 AND 100
          AND m.user_id=ANY(p_user_ids) AND m.status='approved'
          AND EXISTS (SELECT 1 FROM public.tbb_memberships v
                      WHERE v.user_id=auth.uid() AND v.status='approved')
    ), linked AS (
        SELECT l.user_id,t.departments,t.accent_color,t.published
        FROM public.tbb_team_badge_links l
        JOIN eligible e ON e.user_id=l.user_id
        JOIN public.tbb_team_members t ON t.id=l.member_id
    ), ordinary AS (
        SELECT DISTINCT e.user_id,c.role_key,
          CASE WHEN c.role_key='admin' AND t.published AND 'admin'=ANY(t.departments)
               AND a.show_public THEN a.label ELSE c.label END AS label,
          CASE WHEN c.role_key='admin' AND t.published AND 'admin'=ANY(t.departments)
               AND a.show_public THEN COALESCE(t.accent_color,a.color,c.color)
               ELSE c.color END AS color,
          c.icon,c.display_order
        FROM public.tbb_rd_effective_roles e
        JOIN eligible ok ON ok.user_id=e.user_id
        JOIN public.tbb_role_catalog c ON c.role_key=e.role_key
        LEFT JOIN linked t ON t.user_id=e.user_id
        LEFT JOIN public.tbb_team_departments a ON a.department_key='admin'
        WHERE c.active AND c.show_profile AND c.role_key NOT IN ('adult','junior')
          AND NOT (t.user_id IS NOT NULL AND c.role_key IN (
                'custom_team_ambassadors','custom_team_events','custom_team_support',
                'custom_team_vibes','custom_team_design','custom_team_press'))
    ), department_badges AS (
        SELECT t.user_id,('custom_team_'||d.department_key)::text AS role_key,
               d.label,d.color,
               CASE d.department_key WHEN 'ambassadors' THEN 'heart'
                 WHEN 'events' THEN 'sparkles' WHEN 'support' THEN 'star'
                 WHEN 'vibes' THEN 'shield' WHEN 'design' THEN 'flower'
                 WHEN 'press' THEN 'bookmark' ELSE 'star' END::text AS icon,
               d.display_order+10 AS display_order
        FROM linked t
        JOIN public.tbb_team_departments d ON d.department_key=ANY(t.departments)
        WHERE t.published AND d.show_public
          AND d.department_key IN ('ambassadors','events','support','vibes','design','press')
    )
    SELECT b.user_id,b.role_key,b.label,b.color,b.icon
    FROM (SELECT * FROM ordinary UNION ALL SELECT * FROM department_badges) b
    ORDER BY b.display_order,b.role_key;
$$;
REVOKE ALL ON FUNCTION public.tbb_rd_badges(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tbb_rd_badges(uuid[]) TO authenticated;

COMMIT;
