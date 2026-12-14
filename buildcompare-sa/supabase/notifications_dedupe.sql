-- ============================================================
-- notifications de-duplication guard
--
-- The dashboard generates budget alerts client-side with a
-- check-then-insert:
--
--     SELECT id FROM notifications WHERE title = ... AND read = false
--     -- if none, INSERT
--
-- That is a time-of-check/time-of-use race. Two dashboard mounts (two tabs,
-- or a remount inside the 6s fetch window) both see "none" and both insert,
-- so the user collects duplicate "Budget Alert: X" rows.
--
-- Application-side batching narrows the window but cannot close it — only the
-- database can. This partial unique index makes the duplicate physically
-- impossible. The client does a plain INSERT and treats a unique violation
-- (SQLSTATE 23505) as success. It cannot use upsert/ON CONFLICT (user_id,
-- title): a partial index is only an arbiter when the WHERE clause is also
-- given, which PostgREST's onConflict cannot express (error 42P10).
--
-- Partial (WHERE read = false) on purpose: once the user reads an alert, a
-- fresh one for the same project SHOULD be allowed through later.
-- ============================================================

CREATE UNIQUE INDEX IF NOT EXISTS notifications_unread_user_title_idx
    ON public.notifications (user_id, title)
    WHERE read = false;

-- Existing duplicates would make the CREATE INDEX above fail. Collapse them
-- first, keeping the oldest row of each group.
--
-- Run this BEFORE the index if the index creation errors with
-- "could not create unique index":
--
--   DELETE FROM public.notifications n
--   USING public.notifications keep
--   WHERE n.read = false
--     AND keep.read = false
--     AND n.user_id = keep.user_id
--     AND n.title = keep.title
--     AND n.created_at > keep.created_at;
