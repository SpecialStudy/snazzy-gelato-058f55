-- ============================================================================
-- AndroDex — 0006 — Realtime notifications
-- ============================================================================
-- Adds public.notifications to the supabase_realtime publication so the
-- in-app unread badge and the notifications page update live. RLS on
-- public.notifications still applies to realtime events: each user only
-- receives rows where user_id = auth.uid().
--
-- REPLICA IDENTITY FULL lets filtered UPDATE/DELETE events include user_id
-- so the subscription filter (user_id=eq.<uid>) can evaluate them.
-- ============================================================================

alter table public.notifications replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception
  when duplicate_object then
    null;
  when undefined_object then
    -- Publication does not exist in this environment (e.g. plain Postgres).
    null;
end
$$;
