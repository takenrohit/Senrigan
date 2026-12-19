import type { ISODate } from '../lib/dates.ts'

export type Cell =
  | { kind: 'text'; value: string }
  | { kind: 'number'; value: number; percent: boolean }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'date'; value: ISODate }

export type Row = (Cell | null)[]

export interface Sheet {
  name: string
  hidden: boolean
  /** Indexed from the top of the sheet: `rows[0]` is spreadsheet row 1. */
  rows: Row[]
}

export interface Workbook {
  fileName: string
  sheets: Sheet[]
}
