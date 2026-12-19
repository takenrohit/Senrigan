import { createContext, useContext } from 'react'
import { useStore } from 'zustand'
import { createStore, type StoreApi } from 'zustand/vanilla'
import type { WorkbookAnalysis } from '../workbook/analyze.ts'
import { extract, type ImportKinds } from '../workbook/extract.ts'
import { planImport, planRemoval, sheetSummary, type ImportPlan } from './importPlan.ts'
import { applyChange, emptyRecords } from './records.ts'
import { indexedDbRepository, type Repository } from './repository.ts'
import type { Records } from './types.ts'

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
  notify(toast: Pick<Toast, 'message' | 'action'> & Partial<Pick<Toast, 'tone'>>): void
  dismiss(id: string): void
}

export type App = AppState & AppActions
export type AppStore = StoreApi<App>

const TOAST_MS = 5000
const TOAST_EXIT_MS = 180
const MAX_TOASTS = 3

export function recordsOf(state: Records): Records {
  const { sources, goals, tasks, tracks, timeEntries, dayNotes } = state
  return { sources, goals, tasks, tracks, timeEntries, dayNotes }
}

export function createAppStore(repository: Repository): AppStore {
  return createStore<App>()((set, get) => ({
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
      const plan = planImport(analysis.fileName, sheets, extraction, recordsOf(get()))
      await repository.apply(plan.change)
      set(applyChange(recordsOf(get()), plan.change))
      return plan
    },

    async removeSource(sourceId) {
      const change = planRemoval(sourceId, recordsOf(get()))
      await repository.apply(change)
      set(applyChange(recordsOf(get()), change))
    },

    notify({ message, action, tone = 'neutral' }) {
      const id = crypto.randomUUID()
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
  }))
}

export const StoreContext = createContext<AppStore>(createAppStore(indexedDbRepository()))

export function useAppStore(): AppStore {
  return useContext(StoreContext)
}

export function useApp<T>(selector: (state: App) => T): T {
  return useStore(useAppStore(), selector)
}
