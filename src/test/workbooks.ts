import { utils, write, type CellObject } from 'xlsx'

export type FixtureCell = string | number | boolean | null | CellObject

export interface FixtureSheet {
  name: string
  rows: FixtureCell[][]
  hidden?: boolean
}

const EXCEL_EPOCH = Date.UTC(1899, 11, 30)

/** A date cell stored the way Excel stores it: a serial number with a date format. */
export function excelDate(iso: string): CellObject {
  const [year = 1970, month = 1, day = 1] = iso.split('-').map(Number)
  return { t: 'n', v: (Date.UTC(year, month - 1, day) - EXCEL_EPOCH) / 86_400_000, z: 'yyyy-mm-dd' }
}

export function percent(value: number): CellObject {
  return { t: 'n', v: value, z: '0%' }
}

/** Writes sheets to a real workbook file in memory, ready for `readWorkbook`. */
export function buildWorkbook(sheets: FixtureSheet[], bookType: 'xlsx' | 'csv' = 'xlsx') {
  const book = utils.book_new()
  for (const sheet of sheets) {
    utils.book_append_sheet(book, utils.aoa_to_sheet(sheet.rows), sheet.name)
  }
  book.Workbook = { Sheets: sheets.map((sheet) => ({ Hidden: sheet.hidden ? 1 : 0 })) }
  return write(book, { type: 'array', bookType }) as ArrayBuffer
}
