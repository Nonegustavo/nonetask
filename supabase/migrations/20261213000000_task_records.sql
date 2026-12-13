-- Server side of NoneTask's local-first sync, in the same Supabase project as NoneFit (its own table,
-- so neither app sees the other's records). Every row of every local table is one record here, keyed by
-- (user, collection, id). The client owns the schema; the server orders writes (rev) and keeps the
-- newest version of each record. Same design as NoneFit's public.records and NoneCash's public.cash_records. Safe to run again.

create sequence if not exists public.task_records_rev_seq;

create table if not exists public.task_records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  collection text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at bigint not null,
  deleted boolean not null default false,
  rev bigint not null default nextval('public.task_records_rev_seq'),
  primary key (user_id, collection, id)
);

create index if not exists task_records_user_rev_idx on public.task_records (user_id, rev);

-- Every write gets a new rev, so a client can pull "everything after rev N". Revs follow the commit
-- order: each write of a user takes that user's transaction-level advisory lock before its rev and keeps
-- it until the commit, so a pull never moves past a rev that commits a moment later. Other users never
-- wait, and pulls never lock.
create or replace function public.task_records_bump_rev()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
  new.rev := nextval('public.task_records_rev_seq');
  return new;
end;
$$;

drop trigger if exists task_records_bump_rev on public.task_records;
create trigger task_records_bump_rev
  before insert or update on public.task_records
  for each row execute function public.task_records_bump_rev();

alter table public.task_records enable row level security;

drop policy if exists "task records are private" on public.task_records;
create policy "task records are private" on public.task_records
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.task_records to authenticated;
grant usage, select on sequence public.task_records_rev_seq to authenticated;

-- Upsert in which the newest client timestamp wins.
create or replace function public.push_task_records(items jsonb)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.task_records as r (user_id, collection, id, data, updated_at, deleted)
  select (select auth.uid()), i.collection, i.id, coalesce(i.data, '{}'::jsonb), i.updated_at, coalesce(i.deleted, false)
  from jsonb_to_recordset(items) as i (collection text, id text, data jsonb, updated_at bigint, deleted boolean)
  on conflict (user_id, collection, id) do update
    set data = excluded.data,
        updated_at = excluded.updated_at,
        deleted = excluded.deleted
    where r.updated_at < excluded.updated_at;
$$;

revoke execute on function public.push_task_records(jsonb) from public, anon;
grant execute on function public.push_task_records(jsonb) to authenticated;

-- Other apps signed in through Supabase Auth's OAuth 2.1 server (the Claude connectors of NoneFit and
-- NoneCash, in this same project) get the user's own kind of token, with the app's client_id in it. These
-- restrictive policies, which every row must also pass, narrow such a token: it reads the user's own
-- records and adds, changes or deletes nothing. NoneTask's own connector (later) opens what it needs in a
-- migration of its own. The app's own sessions have no client_id, so for them nothing changes.
drop policy if exists "other apps don't add task records" on public.task_records;
create policy "other apps don't add task records" on public.task_records
  as restrictive
  for insert to authenticated
  with check (((select auth.jwt()) ->> 'client_id') is null);

drop policy if exists "other apps don't change task records" on public.task_records;
create policy "other apps don't change task records" on public.task_records
  as restrictive
  for update to authenticated
  using (((select auth.jwt()) ->> 'client_id') is null)
  with check (((select auth.jwt()) ->> 'client_id') is null);

drop policy if exists "other apps don't delete task records" on public.task_records;
create policy "other apps don't delete task records" on public.task_records
  as restrictive
  for delete to authenticated
  using (((select auth.jwt()) ->> 'client_id') is null);
