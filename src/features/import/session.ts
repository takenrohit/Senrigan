import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { analyzeWorkbook, type ImportKind, type WorkbookAnalysis } from '../../workbook/analyze.ts'
import { defaultKinds, type ImportKinds } from '../../workbook/extract.ts'

export const ACCEPTED_EXTENSIONS = ['.xlsx', '.xlsm', '.xls', '.ods', '.csv']
const MAX_BYTES = 25 * 1024 * 1024

/** SheetJS is most of the bundle, so it loads the first time a file is opened. */
export const loadReader = () => import('../../workbook/read.ts')

export type Session =
  | { status: 'idle' }
  | { status: 'reading'; fileName: string }
  | { status: 'review'; fileName: string; analysis: WorkbookAnalysis; kinds: ImportKinds }
  | { status: 'error'; fileName: string; message: string }

interface SessionStore {
  session: Session
  /** True while files are dragged over the window. */
  dragging: boolean
  open(file: File): Promise<void>
  setKind(sheet: string, kind: ImportKind): void
  setDragging(dragging: boolean): void
  reset(): void
}

/** Why Senrigan won't read this file, or null if it will. */
export function problemWith(file: File): string | null {
  const name = file.name.toLowerCase()
  if (!ACCEPTED_EXTENSIONS.some((extension) => name.endsWith(extension))) {
    return 'Senrigan reads .xlsx, .xlsm, .xls, .ods and .csv files.'
  }
  if (file.size > MAX_BYTES) {
    const size = Math.round(file.size / 1024 / 1024)
    return `This file is ${size} MB. Senrigan reads files up to 25 MB.`
  }
  return null
}

/** Lets the "Reading…" state paint before parsing blocks the main thread. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)))
}

export const importSession = createStore<SessionStore>()((set, get) => {
  let attempt = 0

  return {
    session: { status: 'idle' },
    dragging: false,

    async open(file) {
      const current = ++attempt
      const fileName = file.name
      const problem = problemWith(file)
      if (problem) {
        set({ session: { status: 'error', fileName, message: problem } })
        return
      }

      set({ session: { status: 'reading', fileName } })
      try {
        const [data, { readWorkbook }] = await Promise.all([file.arrayBuffer(), loadReader()])
        await nextFrame()
        const analysis = analyzeWorkbook(readWorkbook(data, fileName))
        if (current !== attempt) return
        if (analysis.sheets.length === 0) {
          set({ session: { status: 'error', fileName, message: 'This workbook has no sheets.' } })
          return
        }
        set({ session: { status: 'review', fileName, analysis, kinds: defaultKinds(analysis) } })
      } catch {
        if (current !== attempt) return
        const message = "Couldn't read this file. It may be password-protected or damaged."
        set({ session: { status: 'error', fileName, message } })
      }
    },

    setKind(sheet, kind) {
      const { session } = get()
      if (session.status !== 'review') return
      set({ session: { ...session, kinds: { ...session.kinds, [sheet]: kind } } })
    },

    setDragging(dragging) {
      if (get().dragging !== dragging) set({ dragging })
    },

    reset() {
      attempt++
      set({ session: { status: 'idle' } })
    },
  }
})

export function useImportSession<T>(selector: (state: SessionStore) => T): T {
  return useStore(importSession, selector)
}
