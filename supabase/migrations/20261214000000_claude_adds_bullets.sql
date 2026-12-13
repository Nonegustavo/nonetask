-- NoneTask's own Claude connector (supabase/functions/nonetask-mcp) writes bullets: a new task, event or
-- note on a day's page, in the month's list or in the future log, as rapid logging in the app does. So a
-- token of another app may now add one, and only that: a new open bullet ('entries'), never a reflection,
-- the settings, or a bullet already deleted or closed. It still changes and deletes nothing (see
-- 20261213000000_task_records.sql), so editing, finishing or dropping a bullet stays in the app. A plain
-- insert can't replace a row that is there, so a record the user wrote is never overwritten. Safe to run again.
drop policy if exists "other apps don't add task records" on public.task_records;
drop policy if exists "other apps only add open bullets" on public.task_records;
create policy "other apps only add open bullets" on public.task_records
  as restrictive
  for insert to authenticated
  with check (
    ((select auth.jwt()) ->> 'client_id') is null
    or (collection = 'entries' and not deleted and data ->> 'status' = 'open')
  );
