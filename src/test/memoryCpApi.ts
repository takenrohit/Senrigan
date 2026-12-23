import type { Contest, CpApi, CpData, Problem } from '../data/cp/cpApi.ts'
import { problemKey, type ProblemRef } from '../data/cp/problems.ts'

export interface MemoryCpApi extends CpApi {
  /** What the backend holds now. */
  data: CpData
  /** Makes every call after this one fail, as if the backend went away. */
  fail(): void
}

/** A CP backend held in memory, for tests. */
export function memoryCpApi(
  seed: Partial<CpData> = {},
  cache: Problem[] = [],
  contests: Contest[] = [],
): MemoryCpApi {
  const data: CpData = {
    handles: [],
    lists: [],
    items: [],
    solves: [],
    syncs: [],
    ...structuredClone(seed),
  }
  let failing = false
  let next = 0
  const createId = () => `id-${++next}`
  const same = (a: ProblemRef) => (b: ProblemRef) => problemKey(a) === problemKey(b)

  async function call<T>(run: () => T): Promise<T> {
    await Promise.resolve()
    if (failing) throw new Error('offline')
    return run()
  }

  return {
    data,
    fail: () => {
      failing = true
    },

    load: () => call(() => structuredClone(data)),
    problems: (refs) => call(() => cache.filter((problem) => refs.some(same(problem)))),
    contests: () =>
      call(() =>
        contests
          .filter((contest) => Date.parse(contest.endsAt) > Date.now())
          .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
      ),

    addHandle: (platform, handle) =>
      call(() => {
        const saved = { platform, handle, verified: false }
        data.handles.push(saved)
        return { ...saved }
      }),
    changeHandle: (platform, handle) =>
      call(() => {
        const saved = { platform, handle, verified: false }
        data.handles = data.handles.map((row) => (row.platform === platform ? saved : row))
        return { ...saved }
      }),
    removeHandle: (platform) =>
      call(() => {
        data.handles = data.handles.filter((row) => row.platform !== platform)
      }),

    createList: (title, position) =>
      call(() => {
        const list = { id: createId(), title, position }
        data.lists.push(list)
        return { ...list }
      }),
    renameList: (id, title) =>
      call(() => {
        data.lists = data.lists.map((list) => (list.id === id ? { ...list, title } : list))
      }),
    deleteList: (id) =>
      call(() => {
        data.lists = data.lists.filter((list) => list.id !== id)
        data.items = data.items.filter((item) => item.listId !== id)
      }),

    addItem: (item) =>
      call(() => {
        const added = { ...item, id: createId() }
        data.items.push(added)
        return { ...added }
      }),
    setTopic: (id, topic) =>
      call(() => {
        data.items = data.items.map((item) => (item.id === id ? { ...item, topic } : item))
      }),
    setRemarks: (id, remarks) =>
      call(() => {
        data.items = data.items.map((item) => (item.id === id ? { ...item, remarks } : item))
      }),
    reorderItems: (listId, ids) =>
      call(() => {
        data.items = data.items.map((item) =>
          item.listId === listId && ids.includes(item.id)
            ? { ...item, position: ids.indexOf(item.id) }
            : item,
        )
      }),
    deleteItem: (id) =>
      call(() => {
        data.items = data.items.filter((item) => item.id !== id)
      }),

    addSolve: (ref, solvedAt) =>
      call(() => {
        data.solves.push({ ...ref, solvedAt, source: 'manual' })
      }),
    removeSolve: (ref) =>
      call(() => {
        data.solves = data.solves.filter((solve) => !same(ref)(solve))
      }),

    // Mirrors the import_cp_lists database function.
    importLists: (lists, solves) =>
      call(() => {
        const result = { listsCreated: 0, itemsAdded: 0, remarksAdded: 0, solvesAdded: 0 }
        for (const { title, items } of lists) {
          let list = data.lists.find((l) => l.title.toLowerCase() === title.toLowerCase())
          if (!list) {
            list = { id: createId(), title, position: data.lists.length }
            data.lists.push(list)
            result.listsCreated++
          }
          const listId = list.id
          let position = data.items.filter((item) => item.listId === listId).length
          for (const item of items) {
            const listed = data.items.find((other) => other.listId === listId && same(item)(other))
            if (listed) {
              // Remarks fill in only where there are none.
              if (!listed.remarks && item.remarks.trim()) {
                listed.remarks = item.remarks.trim()
                result.remarksAdded++
              }
              continue
            }
            data.items.push({ ...item, id: createId(), listId, position: position++ })
            result.itemsAdded++
          }
        }
        for (const solve of solves) {
          if (data.solves.some(same(solve))) continue
          data.solves.push({ ...solve, source: 'manual' })
          result.solvesAdded++
        }
        return result
      }),
  }
}
