-- list item difficulty
--
-- A spreadsheet import can give each problem a difficulty. It's kept on the
-- user's list item, not in the shared problem_cache, so one user's sheet never
-- changes what other users see. The CP page shows the platform's difficulty
-- from problem_cache when it has one, and this one otherwise.
--
-- Users set it when they add an item; there's no update grant, because the
-- page doesn't edit it afterwards.
alter table public.list_items
  add column difficulty text check (difficulty in ('Easy', 'Medium', 'Hard'));

grant insert (difficulty) on public.list_items to authenticated;

-- As before, and now saving each item's "difficulty" too.
create or replace function public.import_cp_lists(new_lists jsonb, new_solves jsonb)
  returns jsonb
  language plpgsql security invoker set search_path = ''
as $$
declare
  entry jsonb;
  target uuid;
  next_position integer;
  inserted integer;
  lists_created integer := 0;
  items_added integer := 0;
  solves_added integer := 0;
begin
  if jsonb_typeof(new_lists) is distinct from 'array'
     or jsonb_typeof(new_solves) is distinct from 'array' then
    raise exception 'new_lists and new_solves must be arrays' using errcode = '22023';
  end if;
  if jsonb_array_length(new_lists) > 200 or jsonb_array_length(new_solves) > 5000 then
    raise exception 'too much to import at once' using errcode = '54000';
  end if;

  for entry in select value from jsonb_array_elements(new_lists) loop
    if jsonb_typeof(entry->'items') is distinct from 'array'
       or jsonb_array_length(entry->'items') > 5000 then
      raise exception 'each list needs an items array of at most 5000' using errcode = '22023';
    end if;

    target := null;
    select l.id into target
    from public.lists as l
    where l.user_id = (select auth.uid()) and lower(l.title) = lower(trim(entry->>'title'))
    order by l.position, l.created_at
    limit 1;

    if target is null then
      insert into public.lists (title, position)
      values (
        trim(entry->>'title'),
        (select coalesce(max(l.position) + 1, 0) from public.lists as l
         where l.user_id = (select auth.uid()))
      )
      returning id into target;
      lists_created := lists_created + 1;
    end if;

    select coalesce(max(i.position) + 1, 0) into next_position
    from public.list_items as i
    where i.list_id = target;

    insert into public.list_items (list_id, platform, slug, topic_override, difficulty, position)
    select target, item->>'platform', item->>'slug', nullif(trim(item->>'topic'), ''),
      nullif(item->>'difficulty', ''), next_position + (n - 1)::integer
    from jsonb_array_elements(entry->'items') with ordinality as t(item, n)
    on conflict (list_id, platform, slug) do nothing;
    get diagnostics inserted = row_count;
    items_added := items_added + inserted;
  end loop;

  insert into public.solves (platform, slug, solved_at)
  select s->>'platform', s->>'slug', coalesce((s->>'solved_at')::timestamptz, now())
  from jsonb_array_elements(new_solves) as s
  on conflict (user_id, platform, slug) do nothing;
  get diagnostics solves_added = row_count;

  return jsonb_build_object(
    'lists_created', lists_created,
    'items_added', items_added,
    'solves_added', solves_added
  );
end;
$$;
