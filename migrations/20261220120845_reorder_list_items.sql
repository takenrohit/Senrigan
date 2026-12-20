-- reorder list items
--
-- Moving one problem in a list renumbers the problems between its old and new
-- places. reorder_list_items does that in one request and one transaction: it
-- gives each listed item its index in item_ids as its position.
--
-- It runs as the caller (security invoker), so row-level security and the
-- column grants on list_items still apply: a user can only renumber items in
-- their own lists, and ids from anyone else's list are skipped.
create function public.reorder_list_items(list uuid, item_ids uuid[]) returns void
  language sql security invoker set search_path = ''
as $$
  update public.list_items as item
  set position = (ordered.index - 1)::integer
  from unnest(item_ids) with ordinality as ordered(id, index)
  where item.id = ordered.id
    and item.list_id = list
    and item.position is distinct from (ordered.index - 1)::integer;
$$;

revoke execute on function public.reorder_list_items(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_list_items(uuid, uuid[]) to authenticated;
