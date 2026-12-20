-- create cp tracker
--
-- The competitive-programming tracker: each user's platform handles, the
-- problem lists they build, and the problems they've solved. problem_cache
-- holds public problem metadata shared by everyone, written only by the sync
-- jobs (service_role).
--
-- Columns a user must not set (owner, ids, verification, how a solve was
-- found) are left out of the insert and update grants, so the data API
-- refuses them even before the row-level security policies run.

create schema if not exists private;

create or replace function private.touch_updated_at() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Changing a handle drops its verification: the new handle hasn't been proven.
create or replace function private.reset_handle_verification() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if new.handle is distinct from old.handle then
    new.verify_code := null;
    new.verified_at := null;
  end if;
  return new;
end;
$$;

-- Handles -------------------------------------------------------------------

create table public.platform_handles (
  user_id     text not null default auth.uid()
              references auth."user"(id) on delete cascade,
  platform    text not null check (platform in ('leetcode', 'codeforces', 'codechef')),
  handle      text not null check (handle ~ '^[A-Za-z0-9_.-]{1,64}$'),
  verify_code text,
  verified_at timestamptz,
  created_at  timestamptz not null default now(),
  primary key (user_id, platform)
);

-- Anyone can type any handle, but only one account can verify it.
create unique index platform_handles_verified_idx
  on public.platform_handles (platform, lower(handle)) where verified_at is not null;

create trigger platform_handles_reset_verification
  before update on public.platform_handles
  for each row execute function private.reset_handle_verification();

alter table public.platform_handles enable row level security;
create policy "platform_handles_select_own" on public.platform_handles for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "platform_handles_insert_own" on public.platform_handles for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "platform_handles_update_own" on public.platform_handles for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "platform_handles_delete_own" on public.platform_handles for delete
  to authenticated using ((select auth.uid()) = user_id);

grant select, delete on public.platform_handles to authenticated;
grant insert (platform, handle), update (handle) on public.platform_handles to authenticated;

-- Lists ---------------------------------------------------------------------

create table public.lists (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null default auth.uid()
              references auth."user"(id) on delete cascade,
  title       text not null check (length(title) between 1 and 120),
  description text not null default '' check (length(description) <= 2000),
  visibility  text not null default 'private' check (visibility in ('private', 'public')),
  -- Unguessable, so a public list can only be reached by its link.
  share_slug  text not null unique default replace(gen_random_uuid()::text, '-', ''),
  -- The template a list was cloned from, if any.
  template    text check (length(template) <= 64),
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id)
);

create index lists_user_idx on public.lists (user_id, position);

create trigger lists_touch_updated_at
  before update on public.lists
  for each row execute function private.touch_updated_at();

alter table public.lists enable row level security;
create policy "lists_select_own" on public.lists for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "lists_insert_own" on public.lists for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "lists_update_own" on public.lists for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "lists_delete_own" on public.lists for delete
  to authenticated using ((select auth.uid()) = user_id);

grant select, delete on public.lists to authenticated;
grant insert (title, description, visibility, template, position),
      update (title, description, visibility, position)
  on public.lists to authenticated;

-- List items ----------------------------------------------------------------

create table public.list_items (
  id             uuid primary key default gen_random_uuid(),
  list_id        uuid not null,
  user_id        text not null default auth.uid(),
  platform       text not null check (platform in ('leetcode', 'codeforces', 'codechef')),
  -- LeetCode: the title slug, e.g. two-sum. Codeforces: contest and index, e.g. 1950-A.
  slug           text not null check (slug ~ '^[A-Za-z0-9_-]{1,200}$'),
  topic_override text check (length(topic_override) between 1 and 80),
  position       integer not null default 0,
  added_at       timestamptz not null default now(),
  -- An item always sits in a list owned by the same user.
  foreign key (list_id, user_id) references public.lists (id, user_id) on delete cascade,
  unique (list_id, platform, slug)
);

-- Covers the foreign key, and "this list's items in order" once RLS adds the user filter.
create index list_items_list_idx on public.list_items (list_id, user_id, position);
create index list_items_user_problem_idx on public.list_items (user_id, platform, slug);

alter table public.list_items enable row level security;
create policy "list_items_select_own" on public.list_items for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "list_items_insert_own" on public.list_items for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "list_items_update_own" on public.list_items for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "list_items_delete_own" on public.list_items for delete
  to authenticated using ((select auth.uid()) = user_id);

grant select, delete on public.list_items to authenticated;
grant insert (list_id, platform, slug, topic_override, position),
      update (list_id, topic_override, position)
  on public.list_items to authenticated;

-- Solves --------------------------------------------------------------------

create table public.solves (
  user_id    text not null default auth.uid()
             references auth."user"(id) on delete cascade,
  platform   text not null check (platform in ('leetcode', 'codeforces', 'codechef')),
  slug       text not null check (slug ~ '^[A-Za-z0-9_-]{1,200}$'),
  solved_at  timestamptz not null default now(),
  -- sync: found by a sync job. manual: ticked off or pasted in by the user.
  source     text not null default 'manual' check (source in ('sync', 'manual')),
  notes      text not null default '' check (length(notes) <= 20000),
  created_at timestamptz not null default now(),
  primary key (user_id, platform, slug)
);

create index solves_user_solved_at_idx on public.solves (user_id, solved_at);

alter table public.solves enable row level security;
create policy "solves_select_own" on public.solves for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "solves_insert_own" on public.solves for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "solves_update_own" on public.solves for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "solves_delete_own" on public.solves for delete
  to authenticated using ((select auth.uid()) = user_id);

grant select, delete on public.solves to authenticated;
grant insert (platform, slug, solved_at, notes), update (solved_at, notes)
  on public.solves to authenticated;

-- Problem metadata (shared) -------------------------------------------------

create table public.problem_cache (
  platform   text not null check (platform in ('leetcode', 'codeforces', 'codechef')),
  slug       text not null check (slug ~ '^[A-Za-z0-9_-]{1,200}$'),
  title      text not null,
  -- LeetCode: Easy, Medium or Hard.
  difficulty text check (difficulty in ('Easy', 'Medium', 'Hard')),
  -- Codeforces problem rating, e.g. 1400.
  rating     integer check (rating between 0 and 5000),
  tags       text[] not null default '{}',
  url        text not null check (url ~ '^https://'),
  fetched_at timestamptz not null default now(),
  primary key (platform, slug)
);

-- Public metadata, not users' data: anyone may read it, so shared lists can show titles.
alter table public.problem_cache enable row level security;
create policy "problem_cache_read" on public.problem_cache for select
  to anon, authenticated using (true);

grant select on public.problem_cache to anon, authenticated;
