import { createContext, useContext } from 'react'
import { useStore } from 'zustand'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { todayISO, type ISODate } from '../lib/dates.ts'
import { truncate } from '../lib/format.ts'
import type { WorkbookAnalysis } from '../workbook/analyze.ts'
import { extract, type ImportKinds } from '../workbook/extract.ts'
import { planImport, planRemoval, sheetSummary, type ImportPlan } from './importPlan.ts'
import { applyChange, emptyRecords, revertChange } from './records.ts'
import { indexedDbRepository, type Repository } from './repository.ts'
import type { Change, Records, Task } from './types.ts'

export interface Toast {
  id: string
  message: string
  tone: 'neutral' | 'error'
  action?: { label: string; run: () => void }
  /** Set while the toast animates out. */
  leaving?: boolean
}

export interface AppState extends Records {
  /** `unavailable` when IndexedDB could not be opened, e.g. in some private windows. */
  status: 'loading' | 'ready' | 'unavailable'
  toasts: Toast[]
}

export interface AppActions {
  hydrate(): Promise<void>
  /** Saves first and updates state after, so a failed import changes nothing. */
  importWorkbook(analysis: WorkbookAnalysis, kinds: ImportKinds): Promise<ImportPlan>
  removeSource(sourceId: string): Promise<void>
  toggleTask(id: string): void
  addTask(input: { title: string; goalId: string | null }): Task | null
  deleteTask(id: string): void
  /** Gives each listed task its index as its new position. */
  reorderTasks(orderedIds: string[]): void
  /** Sets the minutes logged on a track for a day; 0 clears the entry. */
  setMinutes(trackId: string, date: ISODate, minutes: number): void
  notify(toast: Pick<Toast, 'message' | 'action'> & Partial<Pick<Toast, 'tone'>>): void
  dismiss(id: string): void
}

export type App = AppState & AppActions
export type AppStore = StoreApi<App>

export interface StoreOptions {
  today?: () => ISODate
  now?: () => Date
  createId?: () => string
}

const TOAST_MS = 5000
const TOAST_EXIT_MS = 180
const MAX_TOASTS = 3

export function recordsOf(state: Records): Records {
  const { sources, goals, tasks, tracks, timeEntries, dayNotes } = state
  return { sources, goals, tasks, tracks, timeEntries, dayNotes }
}

export function createAppStore(
  repository: Repository,
  {
    today = todayISO,
    now = () => new Date(),
    createId = () => crypto.randomUUID(),
  }: StoreOptions = {},
): AppStore {
  return createStore<App>()((set, get) => {
    /**
     * Shows a change at once and saves it in the background. If the save fails,
     * the records it touched go back to how they were and a toast says so.
     */
    function optimistic(change: Change): void {
      const before = recordsOf(get())
      const after = applyChange(before, change)
      set(after)
      repository.apply(change).catch(() => {
        set(revertChange(recordsOf(get()), before, after, change))
        get().notify({ message: "Couldn't save that change, so it was undone.", tone: 'error' })
      })
    }

    return {
      ...emptyRecords(),
      status: 'loading',
      toasts: [],

      async hydrate() {
        try {
          set({ ...(await repository.load()), status: 'ready' })
        } catch {
          set({ status: 'unavailable' })
        }
      },

      async importWorkbook(analysis, kinds) {
        const extraction = extract(analysis, kinds)
        const sheets = sheetSummary(analysis, kinds, extraction)
        const plan = planImport(analysis.fileName, sheets, extraction, recordsOf(get()), {
          now: now(),
          createId,
        })
        await repository.apply(plan.change)
        set(applyChange(recordsOf(get()), plan.change))
        return plan
      },

      async removeSource(sourceId) {
        const change = planRemoval(sourceId, recordsOf(get()))
        await repository.apply(change)
        set(applyChange(recordsOf(get()), change))
      },

      toggleTask(id) {
        const task = get().tasks[id]
        if (!task) return
        const done = !task.done
        optimistic({ put: { tasks: [{ ...task, done, completedOn: done ? today() : null }] } })
      },

      addTask({ title, goalId }) {
        const text = title.trim()
        if (!text) return null
        const last = Object.values(get().tasks)
          .filter((task) => task.goalId === goalId)
          .reduce((max, task) => Math.max(max, task.order), -1)
        const task: Task = {
          id: createId(),
          sourceId: null,
          goalId,
          title: text,
          tags: [],
          notes: null,
          due: null,
          details: [],
          done: false,
          completedOn: null,
          order: last + 1,
          createdAt: now().toISOString(),
        }
        optimistic({ put: { tasks: [task] } })
        return task
      },

      deleteTask(id) {
        const task = get().tasks[id]
        if (!task) return
        optimistic({ delete: { tasks: [id] } })
        get().notify({
          message: `Deleted “${truncate(task.title, 48)}”.`,
          action: { label: 'Undo', run: () => optimistic({ put: { tasks: [task] } }) },
        })
      },

      reorderTasks(orderedIds) {
        const { tasks } = get()
        const moved = orderedIds.flatMap((id, order) => {
          const task = tasks[id]
          return task && task.order !== order ? [{ ...task, order }] : []
        })
        if (moved.length > 0) optimistic({ put: { tasks: moved } })
      },

      setMinutes(trackId, date, minutes) {
        if (!get().tracks[trackId]) return
        const id = `${trackId}:${date}`
        const value = Math.max(0, Math.round(minutes))
        const existing = get().timeEntries[id]
        if ((existing?.minutes ?? 0) === value) return
        optimistic(
          value === 0
            ? { delete: { timeEntries: [id] } }
            : // Edited here, so a re-import of the sheet won't overwrite it.
              { put: { timeEntries: [{ id, trackId, date, minutes: value, sourceId: null }] } },
        )
      },

      notify({ message, action, tone = 'neutral' }) {
        const id = createId()
        set({ toasts: [...get().toasts, { id, message, tone, action }].slice(-MAX_TOASTS) })
        setTimeout(() => get().dismiss(id), TOAST_MS)
      },

      dismiss(id) {
        if (!get().toasts.some((toast) => toast.id === id && !toast.leaving)) return
        set({
          toasts: get().toasts.map((toast) =>
            toast.id === id ? { ...toast, leaving: true } : toast,
          ),
        })
        setTimeout(
          () => set({ toasts: get().toasts.filter((toast) => toast.id !== id) }),
          TOAST_EXIT_MS,
        )
      },
    }
  })
}

export const StoreContext = createContext<AppStore>(createAppStore(indexedDbRepository()))

export function useAppStore(): AppStore {
  return useContext(StoreContext)
}

export function useApp<T>(selector: (state: App) => T): T {
  return useStore(useAppStore(), selector)
}
