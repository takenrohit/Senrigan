import { cellText, normalize } from './text.ts'
import type { Cell, Row, Sheet } from './types.ts'
import { isTotalLabel, readHeader } from './vocabulary.ts'

export interface Column {
  /** Zero-based spreadsheet column. */
  index: number
  header: string
}

export interface DataRow {
  /** One-based spreadsheet row number, for pointing back at the source. */
  number: number
  /** Aligned with `Table.columns`, not with spreadsheet columns. */
  cells: Row
}

export interface Table {
  /** One-based row number of the header. */
  headerRow: number
  columns: Column[]
  rows: DataRow[]
}

const HEADER_SCAN_ROWS = 20
const MAX_HEADER_LENGTH = 60

function filled(row: Row): Cell[] {
  return row.filter((cell): cell is Cell => cell !== null)
}

function isLabel(cell: Cell): boolean {
  return cell.kind === 'text' && cell.value.length <= MAX_HEADER_LENGTH
}

/** At least two short text cells, and little else, on one row. */
function isHeader(row: Row): boolean {
  const cells = filled(row)
  const labels = cells.filter(isLabel).length
  return labels >= 2 && labels / cells.length >= 0.8
}

/** A lone "Tasks" or "Items" heading over a single column of text. */
function isListHeader(rows: Row[], r: number): boolean {
  const row = rows[r] ?? []
  const cells = filled(row)
  const [cell] = cells
  if (cells.length !== 1 || !cell || !isLabel(cell)) return false
  if (readHeader(cellText(cell)).role !== 'title') return false

  const column = row.indexOf(cell)
  const below = rows.slice(r + 1, r + 6).filter((next) => filled(next).length > 0)
  const listed = below.filter((next) => next[column]?.kind === 'text' && filled(next).length === 1)
  return listed.length >= 2 && listed.length === below.length
}

function findHeaderRow(rows: Row[]): number {
  const scan = rows.slice(0, HEADER_SCAN_ROWS)
  const header = scan.findIndex(isHeader)
  return header >= 0 ? header : scan.findIndex((_, r) => isListHeader(rows, r))
}

function isTotalRow(row: DataRow): boolean {
  const first = row.cells.find((cell) => cell !== null)
  return first?.kind === 'text' && isTotalLabel(first.value)
}

function readColumns(header: Row): Column[] {
  const seen = new Map<string, number>()
  const columns: Column[] = []

  header.forEach((cell, index) => {
    if (!cell) return
    const text = cellText(cell)
    const count = (seen.get(normalize(text)) ?? 0) + 1
    seen.set(normalize(text), count)
    columns.push({ index, header: count > 1 ? `${text} (${count})` : text })
  })
  return columns
}

/** Splits the rows under the header into runs separated by blank rows. */
function readBlocks(rows: Row[], from: number, columns: Column[]): DataRow[][] {
  const blocks: DataRow[][] = []
  let block: DataRow[] = []

  for (let r = from; r < rows.length; r++) {
    const source = rows[r] ?? []
    const cells = columns.map(({ index }) => source[index] ?? null)
    if (cells.some((cell) => cell !== null)) {
      block.push({ number: r + 1, cells })
    } else if (block.length > 0) {
      blocks.push(block)
      block = []
    }
  }
  if (block.length > 0) blocks.push(block)
  return blocks
}

/**
 * Later blocks belong to the table only if they fill the same columns as the
 * first one. This drops summary sections that sit under a table after a gap.
 */
function sameShape(first: DataRow[], columnCount: number) {
  const common = Array.from(
    { length: columnCount },
    (_, i) => first.filter((row) => row.cells[i] !== null).length >= first.length / 2,
  )
  const size = common.filter(Boolean).length

  return (block: DataRow[]) => {
    const coverage = block.map(
      (row) => row.cells.filter((cell, i) => cell !== null && common[i]).length / size,
    )
    return coverage.reduce((sum, value) => sum + value, 0) / block.length >= 0.6
  }
}

/** Finds the header row and the data under it, skipping titles, notes and totals. */
export function findTable(sheet: Sheet): Table | null {
  const r = findHeaderRow(sheet.rows)
  if (r < 0) return null

  const columns = readColumns(sheet.rows[r] ?? [])
  const [first = [], ...rest] = readBlocks(sheet.rows, r + 1, columns)
  const fits = sameShape(first, columns.length)
  const rows = [first, ...rest.filter(fits)].flat().filter((row) => !isTotalRow(row))

  return { headerRow: r + 1, columns, rows }
}
