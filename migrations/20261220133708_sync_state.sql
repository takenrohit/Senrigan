-- sync state
--
-- The sync job (functions/sync) reads each user's solved problems from
-- LeetCode and Codeforces. sync_state has one row per handle it syncs: when it
-- last finished, when the next sync is due, how far into the handle's history
-- it has read, and the last error, with a backoff after failures.
--
-- Users can read their own rows, to see when their handles were last synced.
-- Only the job (service_role) writes them, through claim_sync_jobs and plain
-- updates. CodeChef has no API to sync from, so it gets no rows.
create table public.sync_state (
  user_id      text not null,
  platform     text not null check (platform in ('leetcode', 'codeforces')),
  -- The handle the rest of the row describes. A user who changes their handle
  -- gets a fresh sync of the new one.
  handle       text,
  synced_at    timestamptz,
  due_at       timestamptz not null default now(),
  -- The newest solve already read, so the next sync reads only what's newer.
  cursor_at    timestamptz,
  failures     integer not null default 0 check (failures >= 0),
  last_error   text check (length(last_error) <= 500),
  -- Set while a run holds the job, so two runs never sync a handle at once.
  locked_until timestamptz,
  primary key (user_id, platform),
  foreign key (user_id, platform) references public.platform_handles (user_id, platform)
    on delete cascade
);

create index sync_state_due_idx on public.sync_state (due_at);

alter table public.sync_state enable row level security;

create policy "sync_state_select_own" on public.sync_state for select
  to authenticated using ((select auth.uid()) = user_id);

grant select on public.sync_state to authenticated;

-- Gives every syncable handle a row, then claims up to max_jobs that are due:
-- never synced, due again, or whose handle changed since. Claimed rows are
-- locked for lease_seconds, so a run that dies frees its jobs on its own.
create function public.claim_sync_jobs(max_jobs integer, lease_seconds integer)
  returns table (user_id text, platform text, handle text, cursor_at timestamptz)
  language plpgsql security invoker set search_path = ''
as $$
begin
  insert into public.sync_state (user_id, platform)
  select h.user_id, h.platform
  from public.platform_handles as h
  where h.platform in ('leetcode', 'codeforces')
  on conflict do nothing;

  return query
  with due as (
    select s.user_id, s.platform
    from public.sync_state as s
    join public.platform_handles as h using (user_id, platform)
    where (s.due_at <= now() or s.handle is distinct from h.handle)
      and (s.locked_until is null or s.locked_until < now())
    order by s.due_at
    limit max_jobs
    for update of s skip locked
  )
  update public.sync_state as s
  set locked_until = now() + make_interval(secs => lease_seconds)
  from due, public.platform_handles as h
  where s.user_id = due.user_id and s.platform = due.platform
    and h.user_id = s.user_id and h.platform = s.platform
  returning s.user_id, s.platform, h.handle,
    -- A new handle starts from the beginning of its history.
    case when s.handle = h.handle then s.cursor_at end;
end;
$$;

revoke execute on function public.claim_sync_jobs(integer, integer) from public, anon, authenticated;
grant execute on function public.claim_sync_jobs(integer, integer) to service_role;

-- Problems in someone's list that the problem cache has no details for yet,
-- newest first, so the job can look them up.
create function public.uncached_problems(max_rows integer)
  returns table (platform text, slug text)
  language sql stable security invoker set search_path = ''
as $$
  select i.platform, i.slug
  from public.list_items as i
  where i.platform in ('leetcode', 'codeforces')
    and not exists (
      select 1 from public.problem_cache as c
      where c.platform = i.platform and c.slug = i.slug
    )
  group by i.platform, i.slug
  order by max(i.added_at) desc
  limit max_rows;
$$;

revoke execute on function public.uncached_problems(integer) from public, anon, authenticated;
grant execute on function public.uncached_problems(integer) to service_role;
