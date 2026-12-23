-- contests
--
-- Upcoming and running LeetCode and Codeforces contests, for the CP page's
-- contest list. The sync job (service_role) fills the table from each
-- platform's public contest list. It's public information, so anyone may
-- read it, signed in or not.
create table public.contests (
  platform   text not null check (platform in ('leetcode', 'codeforces')),
  -- Codeforces: the contest id, e.g. 2051. LeetCode: the slug, e.g. weekly-contest-430.
  id         text not null check (id ~ '^[A-Za-z0-9_-]{1,100}$'),
  title      text not null check (length(title) between 1 and 200),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  url        text not null check (url ~ '^https://'),
  fetched_at timestamptz not null default now(),
  primary key (platform, id),
  check (ends_at > starts_at)
);

create index contests_ends_at_idx on public.contests (ends_at);

alter table public.contests enable row level security;

create policy "contests_read" on public.contests for select
  to anon, authenticated using (true);

grant select on public.contests to anon, authenticated;

-- Replaces one platform's upcoming contests with the list it publishes now,
-- in one transaction: new and moved contests are saved, upcoming ones that
-- dropped off the list (cancelled) are deleted, and finished ones go too.
-- upcoming: [{ "id": "2051", "title": "…", "starts_at": "…", "ends_at": "…",
--   "url": "https://…" }, …]
create function public.save_contests(source text, upcoming jsonb)
  returns integer
  language plpgsql security invoker set search_path = ''
as $$
declare
  saved integer;
begin
  if source is null or source not in ('leetcode', 'codeforces') then
    raise exception 'unknown platform %', source using errcode = '22023';
  end if;
  if jsonb_typeof(upcoming) is distinct from 'array' or jsonb_array_length(upcoming) > 500 then
    raise exception 'upcoming must be an array of at most 500' using errcode = '22023';
  end if;

  insert into public.contests (platform, id, title, starts_at, ends_at, url, fetched_at)
  select source, c->>'id', c->>'title', (c->>'starts_at')::timestamptz,
    (c->>'ends_at')::timestamptz, c->>'url', now()
  from jsonb_array_elements(upcoming) as c
  on conflict (platform, id) do update
    set title = excluded.title,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at,
        url = excluded.url,
        fetched_at = excluded.fetched_at;
  get diagnostics saved = row_count;

  delete from public.contests as k
  where k.platform = source
    and k.starts_at > now()
    and not exists (select 1 from jsonb_array_elements(upcoming) as c where c->>'id' = k.id);

  delete from public.contests as k where k.ends_at < now();

  return saved;
end;
$$;

revoke execute on function public.save_contests(text, jsonb) from public, anon, authenticated;
grant execute on function public.save_contests(text, jsonb) to service_role;
