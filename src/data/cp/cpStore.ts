import { createContext, useContext } from 'react'
import { useStore } from 'zustand'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { plural, truncate } from '../../lib/format.ts'
import { capitalize } from '../../workbook/text.ts'
import type { App } from '../store.ts'
import type {
  CpApi,
  CpList,
  Difficulty,
  Handle,
  ImportResult,
  ListItem,
  Problem,
  Solve,
  SyncStatus,
} from './cpApi.ts'
import {
  fallbackTitle,
  HANDLE_PATTERN,
  parseProblemLink,
  problemKey,
  type Platform,
  type ProblemRef,
} from './problems.ts'
import type { ImportPlan } from './sheetImport.ts'

export interface CpState {
  status: 'loading' | 'ready' | 'unavailable'
  handles: Partial<Record<Platform, Handle>>
  /** In the user's order. */
  lists: CpList[]
  /** Every list's items, each list's in the user's order. */
  items: ListItem[]
  /** By {@link problemKey}. */
  solves: Record<string, Solve>
  /** Details from the problem cache, by {@link problemKey}. Missing until fetched, or if unknown. */
  problems: Record<string, Problem>
  /** What the sync job last did with each handle. */
  syncs: Partial<Record<Platform, SyncStatus>>
}

export interface CpActions {
  load(): Promise<void>
  /** Each resolves with a message to show if it didn't work. */
  saveHandle(platform: Platform, handle: string): Promise<string | null>
  removeHandle(platform: Platform): Promise<string | null>
  createList(title: string): Promise<string | null>
  addProblem(listId: string, link: string): Promise<string | null>
  /** These show the change at once, and undo it with a toast if saving fails. */
  renameList(id: string, title: string): void
  deleteList(id: string): void
  setTopic(itemId: string, topic: string): void
  setRemarks(itemId: string, remarks: string): void
  /** Gives the list's items the order of `orderedIds`. */
  moveItems(listId: string, orderedIds: string[]): void
  deleteItem(itemId: string): void
  toggleSolved(ref: ProblemRef): void
  /** Saves an import in one go, then reloads. Resolves with a message if it didn't work. */
  importPlan(plan: ImportPlan): Promise<string | null>
}

/** "Added 241 problems in 17 new lists, and ticked off 12 problems." */
export function describeImport({
  listsCreated,
  itemsAdded,
  remarksAdded,
  solvesAdded,
}: ImportResult): string {
  const clauses: string[] = []
  if (itemsAdded > 0) {
    const lists = listsCreated > 0 ? ` in ${plural(listsCreated, 'new list')}` : ''
    clauses.push(`added ${plural(itemsAdded, 'problem')}${lists}`)
  }
  if (remarksAdded > 0) {
    clauses.push(`added remarks to ${plural(remarksAdded, 'problem')} you already had`)
  }
  if (solvesAdded > 0) clauses.push(`ticked off ${plural(solvesAdded, 'problem')}`)
  if (clauses.length === 0) return 'Nothing new to add.'
  const sentence =
    clauses.length === 1
      ? clauses.join('')
      : `${clauses.slice(0, -1).join(', ')}, and ${clauses.at(-1)}`
  return `${capitalize(sentence)}.`
}

export type Cp = CpState & CpActions
export type CpStore = StoreApi<Cp>

export interface CpStoreOptions {
  notify: App['notify']
  now?: () => Date
}

export const MAX_LIST_TITLE = 120
export const MAX_TOPIC = 80
export const MAX_REMARKS = 5000
const SAVE_FAILED = 'Couldn’t save that change, so it was undone.'

const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position

/** A list's items in the user's order. */
export function itemsOf(items: ListItem[], listId: string): ListItem[] {
  return items.filter((item) => item.listId === listId).sort(byPosition)
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const copy = { ...record }
  delete copy[key]
  return copy
}

export function titleOf(state: Pick<CpState, 'problems'>, ref: ProblemRef): string {
  return state.problems[problemKey(ref)]?.title ?? fallbackTitle(ref)
}

/** The platform's difficulty when it gives one, otherwise the one an imported sheet gave. */
export function difficultyOf(state: Pick<CpState, 'problems'>, item: ListItem): Difficulty | null {
  return state.problems[problemKey(item)]?.difficulty ?? item.difficulty
}

/** The user's topic for an item, or the problem's first tag, or null. */
export function topicOf(state: Pick<CpState, 'problems'>, item: ListItem): string | null {
  return item.topic ?? state.problems[problemKey(item)]?.tags[0] ?? null
}

export function createCpStore(api: CpApi, { notify, now = () => new Date() }: CpStoreOptions) {
  return createStore<Cp>()((set, get) => {
    function failed() {
      notify({ message: SAVE_FAILED, tone: 'error' })
    }

    /** Fetches details for problems that don't have them yet. Best effort: titles fall back to slugs. */
    function fetchProblems(refs: ProblemRef[]) {
      const missing = refs.filter((ref) => !get().problems[problemKey(ref)])
      if (missing.length === 0) return
      api
        .problems(missing)
        .then((found) => {
          if (found.length === 0) return
          const problems = { ...get().problems }
          for (const problem of found) problems[problemKey(problem)] = problem
          set({ problems })
        })
        .catch(() => {})
    }

    const replaceItem = (id: string, change: (item: ListItem) => ListItem) =>
      set({ items: get().items.map((item) => (item.id === id ? change(item) : item)) })

    return {
      status: 'loading',
      handles: {},
      lists: [],
      items: [],
      solves: {},
      problems: {},
      syncs: {},

      async load() {
        try {
          const data = await api.load()
          set({
            status: 'ready',
            handles: Object.fromEntries(data.handles.map((handle) => [handle.platform, handle])),
            lists: [...data.lists].sort(byPosition),
            items: data.items,
            solves: Object.fromEntries(data.solves.map((solve) => [problemKey(solve), solve])),
            syncs: Object.fromEntries(data.syncs.map((sync) => [sync.platform, sync])),
          })
          fetchProblems(data.items)
        } catch {
          set({ status: 'unavailable' })
        }
      },

      async saveHandle(platform, value) {
        const handle = value.trim()
        if (!handle) return 'Enter your username.'
        if (!HANDLE_PATTERN.test(handle)) {
          return 'Usernames only have letters, digits, dots, dashes and underscores.'
        }
        const existing = get().handles[platform]
        if (existing?.handle === handle) return null
        try {
          const saved = existing
            ? await api.changeHandle(platform, handle)
            : await api.addHandle(platform, handle)
          set({ handles: { ...get().handles, [platform]: saved } })
          return null
        } catch {
          return 'Couldn’t save that username. Try again.'
        }
      },

      async removeHandle(platform) {
        try {
          await api.removeHandle(platform)
          set({ handles: without(get().handles, platform) })
          return null
        } catch {
          return 'Couldn’t remove that username. Try again.'
        }
      },

      async createList(value) {
        const title = value.trim()
        if (!title) return 'Name the list.'
        if (title.length > MAX_LIST_TITLE) return `Keep it under ${MAX_LIST_TITLE} characters.`
        const position = get().lists.reduce((max, list) => Math.max(max, list.position + 1), 0)
        try {
          const list = await api.createList(title, position)
          set({ lists: [...get().lists, list] })
          return null
        } catch {
          return 'Couldn’t create the list. Try again.'
        }
      },

      async addProblem(listId, link) {
        const ref = parseProblemLink(link)
        if (!ref) return 'Paste a link to a LeetCode or Codeforces problem.'
        const siblings = itemsOf(get().items, listId)
        if (siblings.some((item) => problemKey(item) === problemKey(ref))) {
          return `${titleOf(get(), ref)} is already in this list.`
        }
        const position = siblings.reduce((max, item) => Math.max(max, item.position + 1), 0)
        try {
          const item = await api.addItem({
            ...ref,
            listId,
            topic: null,
            difficulty: null,
            remarks: '',
            position,
          })
          set({ items: [...get().items, item] })
          fetchProblems([ref])
          return null
        } catch {
          return 'Couldn’t add that problem. Try again.'
        }
      },

      renameList(id, value) {
        const title = value.trim().slice(0, MAX_LIST_TITLE)
        const before = get().lists.find((list) => list.id === id)
        if (!before || !title || title === before.title) return
        const rename = (to: string) =>
          set({
            lists: get().lists.map((list) => (list.id === id ? { ...list, title: to } : list)),
          })
        rename(title)
        api.renameList(id, title).catch(() => {
          rename(before.title)
          failed()
        })
      },

      deleteList(id) {
        const list = get().lists.find((candidate) => candidate.id === id)
        if (!list) return
        const items = itemsOf(get().items, id)
        set({
          lists: get().lists.filter((candidate) => candidate.id !== id),
          items: get().items.filter((item) => item.listId !== id),
        })
        api.deleteList(id).catch(() => {
          set({
            lists: [...get().lists, list].sort(byPosition),
            items: [...get().items, ...items],
          })
          failed()
        })
      },

      setTopic(itemId, value) {
        const topic = value.trim().slice(0, MAX_TOPIC) || null
        const before = get().items.find((item) => item.id === itemId)
        if (!before || topic === before.topic) return
        replaceItem(itemId, (item) => ({ ...item, topic }))
        api.setTopic(itemId, topic).catch(() => {
          replaceItem(itemId, (item) => ({ ...item, topic: before.topic }))
          failed()
        })
      },

      setRemarks(itemId, value) {
        const remarks = value.trim().slice(0, MAX_REMARKS)
        const before = get().items.find((item) => item.id === itemId)
        if (!before || remarks === before.remarks) return
        replaceItem(itemId, (item) => ({ ...item, remarks }))
        api.setRemarks(itemId, remarks).catch(() => {
          replaceItem(itemId, (item) => ({ ...item, remarks: before.remarks }))
          failed()
        })
      },

      moveItems(listId, orderedIds) {
        const before = new Map(itemsOf(get().items, listId).map((item) => [item.id, item.position]))
        const position = (item: ListItem, order: Map<string, number>) =>
          item.listId === listId && order.has(item.id) ? order.get(item.id)! : item.position
        const after = new Map(orderedIds.map((id, index) => [id, index]))
        if ([...after].every(([id, index]) => before.get(id) === index)) return

        const reposition = (order: Map<string, number>) =>
          set({ items: get().items.map((item) => ({ ...item, position: position(item, order) })) })
        reposition(after)
        api.reorderItems(listId, orderedIds).catch(() => {
          reposition(before)
          failed()
        })
      },

      deleteItem(itemId) {
        const item = get().items.find((candidate) => candidate.id === itemId)
        if (!item) return
        set({ items: get().items.filter((candidate) => candidate.id !== itemId) })
        api.deleteItem(itemId).catch(() => {
          set({ items: [...get().items, item] })
          failed()
        })
        notify({
          message: `Removed “${truncate(titleOf(get(), item), 48)}”.`,
          action: {
            label: 'Undo',
            run: () => {
              api
                .addItem({
                  listId: item.listId,
                  platform: item.platform,
                  slug: item.slug,
                  topic: item.topic,
                  difficulty: item.difficulty,
                  remarks: item.remarks,
                  position: item.position,
                })
                .then((restored) => set({ items: [...get().items, restored] }))
                .catch(failed)
            },
          },
        })
      },

      toggleSolved(ref) {
        const key = problemKey(ref)
        const existing = get().solves[key]
        const put = (solve: Solve | undefined) =>
          set({ solves: solve ? { ...get().solves, [key]: solve } : without(get().solves, key) })
        if (existing) {
          put(undefined)
          api.removeSolve(ref).catch(() => {
            put(existing)
            failed()
          })
        } else {
          const solve: Solve = {
            platform: ref.platform,
            slug: ref.slug,
            solvedAt: now().toISOString(),
            source: 'manual',
          }
          put(solve)
          api.addSolve(ref, solve.solvedAt).catch(() => {
            put(undefined)
            failed()
          })
        }
      },

      async importPlan(plan) {
        const lists = plan.lists
          .filter((list) => list.items.length > 0 || list.remarksFor.length > 0)
          .map(({ title, items, remarksFor }) => ({
            title,
            // Problems already listed are sent for their remarks; the database keeps everything else.
            items: [
              ...items,
              ...remarksFor.map((ref) => ({ ...ref, topic: null, difficulty: null })),
            ],
          }))
        if (lists.length === 0 && plan.solves.length === 0) {
          return 'Everything in this file is already in your lists.'
        }
        let result: ImportResult
        try {
          result = await api.importLists(lists, plan.solves)
        } catch {
          return 'Couldn’t import the file, so nothing was changed. Try again.'
        }
        await get().load()
        notify({ message: describeImport(result) })
        return null
      },
    }
  })
}

export const CpContext = createContext<CpStore | null>(null)

export function useCp<T>(selector: (state: Cp) => T): T {
  const store = useContext(CpContext)
  if (!store) throw new Error('useCp needs a CpContext provider.')
  return useStore(store, selector)
}
