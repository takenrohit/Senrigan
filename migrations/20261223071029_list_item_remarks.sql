-- list item remarks
--
-- Each problem in a list can have remarks: the user's own notes, such as a
-- mistake to avoid or the approach that worked. They're typed on the CP page
-- or imported from a spreadsheet's notes column. Like a list item's topic,
-- they belong to that item, so the same problem in two lists has two sets.
alter table public.list_items
  add column remarks text not null default '' check (length(remarks) <= 5000);

grant insert (remarks), update (remarks) on public.list_items to authenticated;

-- As before, now saving each item's "remarks" too. A problem already in the
-- list gets the sheet's remarks only if it has none, so remarks written on
-- the CP page are never replaced. Returns "remarks_added" for those.
create or replace function public.import_cp_lists(new_lists jsonb, new_solves jsonb)
  returns jsonb
  language plpgsql security invoker set search_path = ''
as $$
declare
  entry jsonb;
  target uuid;
  next_position integer;
  added_now integer;
  filled_now integer;
  lists_created integer := 0;
  items_added integer := 0;
  remarks_added integer := 0;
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

    -- xmax is 0 on a row this statement inserted, and set on one it updated.
    with written as (
      insert into public.list_items as i
        (list_id, platform, slug, topic_override, difficulty, remarks, position)
      select target, item->>'platform', item->>'slug', nullif(trim(item->>'topic'), ''),
        nullif(item->>'difficulty', ''),
        left(btrim(coalesce(item->>'remarks', ''), E' \t\r\n'), 5000),
        next_position + (n - 1)::integer
      from jsonb_array_elements(entry->'items') with ordinality as t(item, n)
      on conflict (list_id, platform, slug) do update
        set remarks = excluded.remarks
        where i.remarks = '' and excluded.remarks <> ''
      returning (i.xmax = 0) as is_new
    )
    select count(*) filter (where is_new), count(*) filter (where not is_new)
    into added_now, filled_now
    from written;
    items_added := items_added + added_now;
    remarks_added := remarks_added + filled_now;
  end loop;

  insert into public.solves (platform, slug, solved_at)
  select s->>'platform', s->>'slug', coalesce((s->>'solved_at')::timestamptz, now())
  from jsonb_array_elements(new_solves) as s
  on conflict (user_id, platform, slug) do nothing;
  get diagnostics solves_added = row_count;

  return jsonb_build_object(
    'lists_created', lists_created,
    'items_added', items_added,
    'remarks_added', remarks_added,
    'solves_added', solves_added
  );
end;
$$;
