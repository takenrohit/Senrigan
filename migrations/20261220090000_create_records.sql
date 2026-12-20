-- create records
--
-- Senrigan stores every record (imported files, goals, tasks, time tracks,
-- time entries and day notes) as a JSON document in this one table, keyed by
-- the owner, the collection it belongs to and its id. The app already works in
-- whole records and change sets, so it needs documents rather than columns, and
-- new record fields never need a migration.

create table public.records (
  owner_id   text not null default auth.uid()
             references auth."user"(id) on delete cascade,
  collection text not null
             check (collection in ('sources', 'goals', 'tasks', 'tracks', 'timeEntries', 'dayNotes')),
  id         text not null check (length(id) between 1 and 200),
  data       jsonb not null,
  primary key (owner_id, collection, id)
);

-- The primary key starts with owner_id, so it also serves the owner lookups in the policies.

alter table public.records enable row level security;

create policy "records_select_own" on public.records for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "records_insert_own" on public.records for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "records_update_own" on public.records for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "records_delete_own" on public.records for delete
  to authenticated using ((select auth.uid()) = owner_id);

grant select, insert, update, delete on public.records to authenticated;

-- Applies one change set in a single transaction, so an import lands whole or
-- not at all. It runs as the caller (security invoker), so the policies above
-- still decide which rows it can touch.
create function public.apply_change(puts jsonb, deletes jsonb) returns void
  language plpgsql security invoker set search_path = ''
as $$
begin
  delete from public.records r
   using jsonb_to_recordset(coalesce(deletes, '[]'::jsonb)) as d(collection text, id text)
   where r.owner_id = (select auth.uid())
     and r.collection = d.collection
     and r.id = d.id;

  insert into public.records (owner_id, collection, id, data)
  select (select auth.uid()), p.collection, p.id, p.data
    from jsonb_to_recordset(coalesce(puts, '[]'::jsonb)) as p(collection text, id text, data jsonb)
  on conflict (owner_id, collection, id) do update set data = excluded.data;
end;
$$;

revoke execute on function public.apply_change(jsonb, jsonb) from public, anon;
grant execute on function public.apply_change(jsonb, jsonb) to authenticated;
