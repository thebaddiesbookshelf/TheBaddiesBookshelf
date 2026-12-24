-- TBB Phase 11: realtime invalidation signals for the existing pink bell.
-- No message bodies, friend-request details or announcements enter this table.
-- Applies to the linked TBB production database. No existing data is removed.
BEGIN;

CREATE TABLE public.tbb_bell_refresh_signals (
  topic text PRIMARY KEY,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (topic = 'announcements' OR topic ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
);
ALTER TABLE public.tbb_bell_refresh_signals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbb_bell_refresh_signals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tbb_bell_refresh_signals TO authenticated;
CREATE POLICY tbb_bell_read_own_signal
  ON public.tbb_bell_refresh_signals FOR SELECT TO authenticated
  USING (
    (topic = (SELECT auth.uid())::text OR topic = 'announcements')
    AND EXISTS (
      SELECT 1 FROM public.tbb_memberships AS m
      WHERE m.user_id = (SELECT auth.uid()) AND m.status = 'approved'
    )
  );

CREATE FUNCTION public.tbb_signal_bell_refresh()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  before_row jsonb;
  after_row jsonb;
  row_data jsonb;
  topics text[] := ARRAY[]::text[];
  target_topic text;
  participant_topics text[];
  conversation_key public.tbb_vm_conversations.id%TYPE;
BEGIN
  IF TG_OP <> 'INSERT' THEN before_row := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN after_row := to_jsonb(NEW); END IF;

  FOREACH row_data IN ARRAY ARRAY[before_row, after_row] LOOP
    IF row_data IS NULL THEN CONTINUE; END IF;
    CASE TG_TABLE_NAME
      WHEN 'tbb_friend_requests' THEN
        topics := array_append(topics, row_data->>'receiver_id');
      WHEN 'tbb_friend_notifications' THEN
        topics := array_append(topics, row_data->>'recipient_id');
      WHEN 'tbb_vm_conversations' THEN
        topics := array_append(topics, row_data->>'member_a');
        topics := array_append(topics, row_data->>'member_b');
      WHEN 'tbb_vm_messages' THEN
        -- The conversation determines both participants. Never publish message data.
        conversation_key := row_data->>'conversation_id';
        SELECT ARRAY[c.member_a::text, c.member_b::text]
          INTO participant_topics
          FROM public.tbb_vm_conversations AS c
          WHERE c.id = conversation_key;
        IF FOUND THEN
          topics := topics || participant_topics;
        END IF;
      WHEN 'tbb_post_announcements' THEN
        IF row_data->>'status' = 'published' THEN
          topics := array_append(topics, 'announcements');
        END IF;
      ELSE
        RAISE EXCEPTION 'Unexpected notification trigger source';
    END CASE;
  END LOOP;

  -- Consistent ordering minimizes lock contention between participants.
  FOR target_topic IN
    SELECT DISTINCT t FROM unnest(topics) AS u(t)
    WHERE t IS NOT NULL ORDER BY t
  LOOP
    INSERT INTO public.tbb_bell_refresh_signals(topic, changed_at)
    VALUES (target_topic, clock_timestamp())
    ON CONFLICT (topic) DO UPDATE SET changed_at = EXCLUDED.changed_at;
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Notifications are best-effort: a signal failure must not lose a real message
  -- or prevent an existing member action. The existing polling remains active.
  RAISE WARNING 'TBB bell signal failed for %, SQLSTATE %', TG_TABLE_NAME, SQLSTATE;
  RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.tbb_signal_bell_refresh() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER tbb_bell_signal_friend_requests
AFTER INSERT OR UPDATE OR DELETE ON public.tbb_friend_requests
FOR EACH ROW EXECUTE FUNCTION public.tbb_signal_bell_refresh();
CREATE TRIGGER tbb_bell_signal_friend_notifications
AFTER INSERT OR UPDATE OR DELETE ON public.tbb_friend_notifications
FOR EACH ROW EXECUTE FUNCTION public.tbb_signal_bell_refresh();
CREATE TRIGGER tbb_bell_signal_mail_conversations
AFTER INSERT OR UPDATE OR DELETE ON public.tbb_vm_conversations
FOR EACH ROW EXECUTE FUNCTION public.tbb_signal_bell_refresh();
CREATE TRIGGER tbb_bell_signal_mail_messages
AFTER INSERT OR UPDATE OR DELETE ON public.tbb_vm_messages
FOR EACH ROW EXECUTE FUNCTION public.tbb_signal_bell_refresh();
CREATE TRIGGER tbb_bell_signal_announcements
AFTER INSERT OR UPDATE OR DELETE ON public.tbb_post_announcements
FOR EACH ROW EXECUTE FUNCTION public.tbb_signal_bell_refresh();

-- Publish only the new signal table. No change to existing publication tables.
ALTER PUBLICATION supabase_realtime ADD TABLE public.tbb_bell_refresh_signals;
NOTIFY pgrst, 'reload schema';
COMMIT;
