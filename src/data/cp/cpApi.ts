import type { BackendClient } from '@aws-amplifygen3/backend-client-js'
import { platforms, type Platform, type ProblemRef } from './problems.ts'

export interface Handle {
  platform: Platform
  handle: string
  verified: boolean
}

export interface CpList {
  id: string
  title: string
  position: number
}

export type Difficulty = 'Easy' | 'Medium' | 'Hard'

export interface ListItem extends ProblemRef {
  id: string
  listId: string
  /** Set by the user; otherwise the problem's first tag is its topic. */
  topic: string | null
  /** From an imported sheet. Shown only when the platform gives none. */
  difficulty: Difficulty | null
  /** The user's notes on the problem, typed on the CP page or imported. Empty when there are none. */
  remarks: string
  position: number
}

export interface Solve extends ProblemRef {
  solvedAt: string
  /** `sync` when a sync job found it on the platform, `manual` when ticked by hand. */
  source: 'sync' | 'manual'
}

/** Public details of a problem, from the shared problem cache. */
export interface Problem extends ProblemRef {
  title: string
  difficulty: Difficulty | null
  /** Codeforces problem rating, e.g. 1400. */
  rating: number | null
  tags: string[]
}

/** A contest that's coming up or running, from the shared contest list. */
export interface Contest {
  platform: Platform
  /** Codeforces: the contest id. LeetCode: the contest's slug. */
  id: string
  title: string
  startsAt: string
  endsAt: string
  url: string
}

/** What the sync job last did with a handle. */
export interface SyncStatus {
  platform: Platform
  /** The handle this describes; a handle changed since hasn't been synced yet. */
  handle: string | null
  syncedAt: string | null
  error: string | null
}

export interface CpData {
  handles: Handle[]
  lists: CpList[]
  items: ListItem[]
  solves: Solve[]
  syncs: SyncStatus[]
}

/** The CP tracker's calls to the backend. The tables are in migrations/. */
export interface CpApi {
  load(): Promise<CpData>
  /** Details of the given problems that the cache has; the rest are left out. */
  problems(refs: ProblemRef[]): Promise<Problem[]>
  /** Contests that haven't finished, soonest first. Works signed out too. */
  contests(): Promise<Contest[]>
  addHandle(platform: Platform, handle: string): Promise<Handle>
  changeHandle(platform: Platform, handle: string): Promise<Handle>
  removeHandle(platform: Platform): Promise<void>
  createList(title: string, position: number): Promise<CpList>
  renameList(id: string, title: string): Promise<void>
  deleteList(id: string): Promise<void>
  addItem(item: Omit<ListItem, 'id'>): Promise<ListItem>
  setTopic(id: string, topic: string | null): Promise<void>
  setRemarks(id: string, remarks: string): Promise<void>
  /** Gives each item its index in `ids` as its position, in one transaction. */
  reorderItems(listId: string, ids: string[]): Promise<void>
  deleteItem(id: string): Promise<void>
  addSolve(ref: ProblemRef, solvedAt: string): Promise<void>
  removeSolve(ref: ProblemRef): Promise<void>
  /**
   * Adds lists, problems and solves in one transaction. A list named like an
   * existing one (ignoring case) gets the new problems at its end. A problem
   * already in the list gets the sent remarks only if it has none.
   */
  importLists(lists: ImportedList[], solves: Omit<Solve, 'source'>[]): Promise<ImportResult>
}

export interface ImportedList {
  title: string
  items: (ProblemRef & {
    topic: string | null
    difficulty: Difficulty | null
    remarks: string
  })[]
}

export interface ImportResult {
  listsCreated: number
  itemsAdded: number
  /** Problems already in a list that got remarks from the import. */
  remarksAdded: number
  solvesAdded: number
}

interface Result<T> {
  data: T | null
  error: { message: string } | null
}

function unwrap<T>({ data, error }: Result<T>): T {
  if (error) throw new Error(error.message)
  return data as T
}

function check({ error }: { error: { message: string } | null }): void {
  if (error) throw new Error(error.message)
}

const PAGE_SIZE = 1000
/** Keeps `in (…)` filters well inside URL length limits. */
const LOOKUP_SIZE = 100

/** Reads every page of a query; the data API returns at most a page per request. */
async function everyRow<T>(page: (from: number, to: number) => PromiseLike<Result<T[]>>) {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const batch = unwrap(await page(from, from + PAGE_SIZE - 1)) ?? []
    rows.push(...batch)
    if (batch.length < PAGE_SIZE) return rows
  }
}

export function isDifficulty(value: unknown): value is Difficulty {
  return value === 'Easy' || value === 'Medium' || value === 'Hard'
}

function isPlatform(value: unknown): value is Platform {
  return (platforms as readonly unknown[]).includes(value)
}

interface HandleRow {
  platform: string
  handle: string
  verified_at: string | null
}

const toHandle = (row: HandleRow): Handle => ({
  platform: row.platform as Platform,
  handle: row.handle,
  verified: row.verified_at !== null,
})

interface ItemRow {
  id: string
  list_id: string
  platform: string
  slug: string
  topic_override: string | null
  difficulty: string | null
  remarks: string | null
  position: number
}

const toItem = (row: ItemRow): ListItem => ({
  id: row.id,
  listId: row.list_id,
  platform: row.platform as Platform,
  slug: row.slug,
  topic: row.topic_override,
  difficulty: isDifficulty(row.difficulty) ? row.difficulty : null,
  remarks: row.remarks ?? '',
  position: row.position,
})

const HANDLE_COLUMNS = 'platform, handle, verified_at'
const ITEM_COLUMNS = 'id, list_id, platform, slug, topic_override, difficulty, remarks, position'

export function amplifyCpApi(client: BackendClient): CpApi {
  return {
    async load() {
      const [handles, lists, items, solves, syncs] = await Promise.all([
        everyRow<HandleRow>((from, to) =>
          client.from('platform_handles').select(HANDLE_COLUMNS).order('platform').range(from, to),
        ),
        everyRow<CpList>((from, to) =>
          client.from('lists').select('id, title, position').order('id').range(from, to),
        ),
        everyRow<ItemRow>((from, to) =>
          client.from('list_items').select(ITEM_COLUMNS).order('id').range(from, to),
        ),
        everyRow<{ platform: string; slug: string; solved_at: string; source: string }>(
          (from, to) =>
            client
              .from('solves')
              .select('platform, slug, solved_at, source')
              .order('platform')
              .order('slug')
              .range(from, to),
        ),
        everyRow<{
          platform: string
          handle: string | null
          synced_at: string | null
          last_error: string | null
        }>((from, to) =>
          client
            .from('sync_state')
            .select('platform, handle, synced_at, last_error')
            .order('platform')
            .range(from, to),
        ),
      ])
      return {
        handles: handles.filter((row) => isPlatform(row.platform)).map(toHandle),
        lists,
        items: items.filter((row) => isPlatform(row.platform)).map(toItem),
        solves: solves
          .filter((row) => isPlatform(row.platform))
          .map((row) => ({
            platform: row.platform as Platform,
            slug: row.slug,
            solvedAt: row.solved_at,
            source: row.source === 'sync' ? 'sync' : 'manual',
          })),
        syncs: syncs
          .filter((row) => isPlatform(row.platform))
          .map((row) => ({
            platform: row.platform as Platform,
            handle: row.handle,
            syncedAt: row.synced_at,
            error: row.last_error,
          })),
      }
    },

    async problems(refs) {
      const lookups = platforms.flatMap((platform) => {
        const slugs = [
          ...new Set(refs.filter((ref) => ref.platform === platform).map((r) => r.slug)),
        ]
        const chunks: string[][] = []
        for (let i = 0; i < slugs.length; i += LOOKUP_SIZE)
          chunks.push(slugs.slice(i, i + LOOKUP_SIZE))
        return chunks.map((chunk) =>
          client
            .from('problem_cache')
            .select('platform, slug, title, difficulty, rating, tags')
            .eq('platform', platform)
            .in('slug', chunk),
        )
      })
      const pages = await Promise.all(lookups)
      return pages.flatMap((page) => unwrap<Problem[]>(page) ?? [])
    },

    async contests() {
      const rows = unwrap<
        {
          platform: string
          id: string
          title: string
          starts_at: string
          ends_at: string
          url: string
        }[]
      >(
        await client
          .from('contests')
          .select('platform, id, title, starts_at, ends_at, url')
          .gt('ends_at', new Date().toISOString())
          .order('starts_at')
          .limit(100),
      )
      return (rows ?? [])
        .filter((row) => isPlatform(row.platform))
        .map((row) => ({
          platform: row.platform as Platform,
          id: row.id,
          title: row.title,
          startsAt: row.starts_at,
          endsAt: row.ends_at,
          url: row.url,
        }))
    },

    async addHandle(platform, handle) {
      return toHandle(
        unwrap(
          await client
            .from('platform_handles')
            .insert({ platform, handle })
            .select(HANDLE_COLUMNS)
            .single(),
        ),
      )
    },

    async changeHandle(platform, handle) {
      return toHandle(
        unwrap(
          await client
            .from('platform_handles')
            .update({ handle })
            .eq('platform', platform)
            .select(HANDLE_COLUMNS)
            .single(),
        ),
      )
    },

    async removeHandle(platform) {
      check(await client.from('platform_handles').delete().eq('platform', platform))
    },

    async createList(title, position) {
      return unwrap(
        await client
          .from('lists')
          .insert({ title, position })
          .select('id, title, position')
          .single(),
      )
    },

    async renameList(id, title) {
      check(await client.from('lists').update({ title }).eq('id', id))
    },

    async deleteList(id) {
      check(await client.from('lists').delete().eq('id', id))
    },

    async addItem({ listId, platform, slug, topic, difficulty, remarks, position }) {
      return toItem(
        unwrap(
          await client
            .from('list_items')
            .insert({
              list_id: listId,
              platform,
              slug,
              topic_override: topic,
              difficulty,
              remarks,
              position,
            })
            .select(ITEM_COLUMNS)
            .single(),
        ),
      )
    },

    async setTopic(id, topic) {
      check(await client.from('list_items').update({ topic_override: topic }).eq('id', id))
    },

    async setRemarks(id, remarks) {
      check(await client.from('list_items').update({ remarks }).eq('id', id))
    },

    async reorderItems(listId, ids) {
      check(await client.rpc('reorder_list_items', { list: listId, item_ids: ids }))
    },

    async deleteItem(id) {
      check(await client.from('list_items').delete().eq('id', id))
    },

    async addSolve({ platform, slug }, solvedAt) {
      check(await client.from('solves').insert({ platform, slug, solved_at: solvedAt }))
    },

    async removeSolve({ platform, slug }) {
      check(await client.from('solves').delete().match({ platform, slug }))
    },

    async importLists(lists, solves) {
      const result = unwrap<{
        lists_created: number
        items_added: number
        remarks_added: number
        solves_added: number
      }>(
        await client.rpc('import_cp_lists', {
          new_lists: lists.map(({ title, items }) => ({
            title,
            items: items.map(({ platform, slug, topic, difficulty, remarks }) => ({
              platform,
              slug,
              topic,
              difficulty,
              remarks,
            })),
          })),
          new_solves: solves.map(({ platform, slug, solvedAt }) => ({
            platform,
            slug,
            solved_at: solvedAt,
          })),
        }),
      )
      return {
        listsCreated: result.lists_created,
        itemsAdded: result.items_added,
        remarksAdded: result.remarks_added,
        solvesAdded: result.solves_added,
      }
    },
  }
}
