import { read, SSF, type CellObject, type WorkSheet } from 'xlsx'
import { isoDate, toISODate } from '../lib/dates.ts'
import type { Cell, Row, Workbook } from './types.ts'

/** Cells that only hold a placeholder dash or dot are treated as empty. */
const PLACEHOLDER = /^[\s\-–—_.]*$/

interface DateCode {
  y: number
  m: number
  d: number
}

// SheetJS types its number-format helpers as `any`.
const isDateFormat = (format: string): boolean => SSF.is_date(format) === true
const parseDateCode = (serial: number, date1904: boolean): DateCode =>
  SSF.parse_date_code(serial, { date1904 }) as DateCode

function toCell(cell: CellObject | undefined, date1904: boolean): Cell | null {
  if (!cell) return null

  switch (cell.t) {
    case 'b':
      return { kind: 'boolean', value: cell.v === true }
    case 'n': {
      const value = Number(cell.v)
      if (!Number.isFinite(value)) return null
      const format = typeof cell.z === 'string' ? cell.z : ''
      // Serials below 1 with a date format are times of day, not dates.
      if (value >= 1 && format && isDateFormat(format)) {
        const { y, m, d } = parseDateCode(value, date1904)
        return { kind: 'date', value: isoDate(y, m, d) }
      }
      return { kind: 'number', value, percent: format.includes('%') }
    }
    case 'd': {
      // SheetJS builds Date cells at local midnight.
      const value = cell.v instanceof Date ? cell.v : new Date(String(cell.v))
      return Number.isNaN(value.getTime()) ? null : { kind: 'date', value: toISODate(value) }
    }
    case 's': {
      const value = String(cell.v ?? '').trim()
      if (PLACEHOLDER.test(value)) return null
      const link = cell.l?.Target?.trim()
      return link ? { kind: 'text', value, link } : { kind: 'text', value }
    }
    default:
      // 'e' (error) and 'z' (blank stub) carry no usable value.
      return null
  }
}

function readRows(sheet: WorkSheet | undefined, date1904: boolean): Row[] {
  const data = sheet?.['!data'] ?? []
  const rows: Row[] = []

  for (let r = 0; r < data.length; r++) {
    const source = data[r] ?? []
    const row: Row = []
    for (let c = 0; c < source.length; c++) row.push(toCell(source[c], date1904))
    while (row.length > 0 && row[row.length - 1] === null) row.pop()
    rows.push(row)
  }

  while (rows.length > 0 && rows[rows.length - 1]?.length === 0) rows.pop()
  return rows
}

/** Parses an .xlsx, .xlsm, .xls, .ods or .csv file into plain rows of typed cells. */
export function readWorkbook(data: ArrayBuffer, fileName: string): Workbook {
  // Wrapping the buffer keeps SheetJS's type checks working for buffers from another realm.
  const book = read(new Uint8Array(data), {
    type: 'array',
    dense: true,
    cellNF: true,
    cellDates: false,
  })
  const date1904 = book.Workbook?.WBProps?.date1904 === true
  const visibility = book.Workbook?.Sheets ?? []

  return {
    fileName,
    sheets: book.SheetNames.map((name, index) => ({
      name,
      hidden: (visibility[index]?.Hidden ?? 0) !== 0,
      rows: readRows(book.Sheets[name], date1904),
    })),
  }
}
