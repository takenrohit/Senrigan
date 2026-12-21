-- import cp lists
--
-- The CP page can import problem lists from a spreadsheet. import_cp_lists
-- saves a whole import in one request and one transaction, so a failed import
-- changes nothing.
--
-- new_lists: [{ "title": "Graphs", "items": [{ "platform": "leetcode",
--   "slug": "course-schedule", "topic": "BFS" }, …] }, …]
-- new_solves: [{ "platform": "leetcode", "slug": "two-sum",
--   "solved_at": "2026-12-01T12:00:00Z" }, …]
--
-- A list whose title matches one of the user's lists (ignoring case) gets the
-- new problems added at its end; problems already in it and solves already
-- recorded are left as they are. Nothing is removed.
--
-- It runs as the caller (security invoker), so row-level security and the
-- column grants apply as they do to the user's other requests.
create function public.import_cp_lists(new_lists jsonb, new_solves jsonb)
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

    insert into public.list_items (list_id, platform, slug, topic_override, position)
    select target, item->>'platform', item->>'slug', nullif(trim(item->>'topic'), ''),
      next_position + (n - 1)::integer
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

revoke execute on function public.import_cp_lists(jsonb, jsonb) from public, anon;
grant execute on function public.import_cp_lists(jsonb, jsonb) to authenticated;
