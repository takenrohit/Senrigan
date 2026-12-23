-- remove codechef
--
-- Senrigan tracks LeetCode and Codeforces only. This deletes every CodeChef
-- handle, list item, solve and cached problem, then narrows each table's
-- platform check so CodeChef rows can't come back.
--
-- The deletes can't be undone. sync_state never held CodeChef rows.
delete from public.solves where platform = 'codechef';
delete from public.list_items where platform = 'codechef';
delete from public.problem_cache where platform = 'codechef';
delete from public.platform_handles where platform = 'codechef';

alter table public.platform_handles
  drop constraint platform_handles_platform_check,
  add constraint platform_handles_platform_check check (platform in ('leetcode', 'codeforces'));

alter table public.list_items
  drop constraint list_items_platform_check,
  add constraint list_items_platform_check check (platform in ('leetcode', 'codeforces'));

alter table public.solves
  drop constraint solves_platform_check,
  add constraint solves_platform_check check (platform in ('leetcode', 'codeforces'));

alter table public.problem_cache
  drop constraint problem_cache_platform_check,
  add constraint problem_cache_platform_check check (platform in ('leetcode', 'codeforces'));
