import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import {
  findProblems,
  type ImportChoices,
  type ProblemWorkbook,
} from '../../data/cp/sheetImport.ts'
import { loadReader, problemWith } from '../import/session.ts'

export type CpImportSession =
  | { status: 'idle' }
  | { status: 'reading'; fileName: string }
  | { status: 'review'; found: ProblemWorkbook; choices: ImportChoices }
  | { status: 'error'; fileName: string; message: string }

interface CpImportStore {
  session: CpImportSession
  open(file: File): Promise<void>
  choose(choices: Partial<ImportChoices>): void
  reset(): void
}

/** A spreadsheet of problem links being read and reviewed on the CP page. */
export const cpImport = createStore<CpImportStore>()((set, get) => {
  let attempt = 0

  return {
    session: { status: 'idle' },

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
        const found = findProblems(readWorkbook(data, fileName))
        if (current !== attempt) return
        if (found.sheets.length === 0) {
          const message =
            'No LeetCode, Codeforces or CodeChef problem links in this file. Each problem needs a link to it, in a column or as the cell’s hyperlink.'
          set({ session: { status: 'error', fileName, message } })
          return
        }
        set({ session: { status: 'review', found, choices: found.suggested } })
      } catch {
        if (current !== attempt) return
        const message = 'Couldn’t read this file. It may be password-protected or damaged.'
        set({ session: { status: 'error', fileName, message } })
      }
    },

    choose(choices) {
      const { session } = get()
      if (session.status !== 'review') return
      set({ session: { ...session, choices: { ...session.choices, ...choices } } })
    },

    reset() {
      attempt++
      set({ session: { status: 'idle' } })
    },
  }
})

export function useCpImport<T>(selector: (state: CpImportStore) => T): T {
  return useStore(cpImport, selector)
}
