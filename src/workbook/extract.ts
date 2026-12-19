import type { ISODate } from '../lib/dates.ts'
import type { AnalyzedColumn, ImportKind, SheetAnalysis, WorkbookAnalysis } from './analyze.ts'
import type { DataRow } from './table.ts'
import { capitalize, cellText, normalize, splitList } from './text.ts'
import type { Cell } from './types.ts'
import { isDone, type Role } from './vocabulary.ts'
import { parseWindow, type DateRange } from './window.ts'

export interface Detail {
  label: string
  value: string
}

export interface SourceRef {
  sheet: string
  row: number
}

export interface ExtractedGoal {
  /** Normalised name used to link tasks to this goal. */
  key: string
  /** A short identifier such as "Phase 1", when the sheet has one. */
  code: string | null
  title: string
  outcome: string | null
  window: (DateRange & { label: string }) | null
  details: Detail[]
  source: SourceRef | null
}

export interface ExtractedTask {
  goalKey: string
  title: string
  tags: string[]
  notes: string | null
  due: ISODate | null
  done: boolean
  completedOn: ISODate | null
  details: Detail[]
  source: SourceRef
}

export interface ExtractedTrack {
  key: string
  name: string
  /** Minutes per day. */
  dailyTarget: number | null
}

export interface ExtractedEntry {
  trackKey: string
  date: ISODate
  minutes: number
}

export interface ExtractedNote {
  date: ISODate
  label: string
  value: string
}

export interface SheetYield {
  goals: number
  tasks: number
  tracks: number
  days: number
}

export interface Extraction {
  goals: ExtractedGoal[]
  tasks: ExtractedTask[]
  tracks: ExtractedTrack[]
  entries: ExtractedEntry[]
  notes: ExtractedNote[]
  yields: Record<string, SheetYield>
}

export type ImportKinds = Record<string, ImportKind>

export function defaultKinds(analysis: WorkbookAnalysis): ImportKinds {
  return Object.fromEntries(
    analysis.sheets.map((sheet) => [
      sheet.name,
      sheet.kind === 'tasks' || sheet.kind === 'goals' || sheet.kind === 'log'
        ? sheet.kind
        : 'skip',
    ]),
  )
}

const DETAIL_ROLES: Role[] = ['detail', 'list', 'tag', 'group', 'key', 'notes', 'outcome']

function columns(sheet: SheetAnalysis, ...roles: Role[]): AnalyzedColumn[] {
  return sheet.columns.filter((candidate) => roles.includes(candidate.role))
}

function column(sheet: SheetAnalysis, ...roles: Role[]): AnalyzedColumn | undefined {
  for (const role of roles) {
    const match = sheet.columns.find((candidate) => candidate.role === role)
    if (match) return match
  }
  return undefined
}

function cell(row: DataRow, col: AnalyzedColumn | undefined): Cell | null {
  return col ? (row.cells[col.position] ?? null) : null
}

function text(row: DataRow, col: AnalyzedColumn | undefined): string {
  return cellText(cell(row, col)).trim()
}

function date(row: DataRow, col: AnalyzedColumn | undefined): ISODate | null {
  const value = cell(row, col)
  return value?.kind === 'date' ? value.value : null
}

function window(row: DataRow, col: AnalyzedColumn | undefined): ExtractedGoal['window'] {
  const value = cell(row, col)
  if (!value) return null
  if (value.kind === 'date') return { start: value.value, end: value.value, label: value.value }
  const label = cellText(value)
  const range = parseWindow(label)
  return range ? { ...range, label } : null
}

function details(row: DataRow, cols: AnalyzedColumn[]): Detail[] {
  return cols.flatMap((col) => {
    const value = text(row, col)
    return value ? [{ label: col.label, value }] : []
  })
}

function isChecked(value: Cell | null): boolean | null {
  if (!value) return null
  return value.kind === 'boolean' ? value.value : isDone(cellText(value))
}

/**
 * Rows with a single filled cell, sitting above fuller rows, act as section
 * headings in sheets that have no grouping column.
 */
function sectionRows(sheet: SheetAnalysis, rows: DataRow[]): Set<number> {
  const sparse = (row: DataRow | undefined) =>
    row !== undefined && row.cells.filter(Boolean).length === 1
  const sections = rows.filter((row, i) => sparse(row) && !sparse(rows[i + 1]) && rows[i + 1])
  const rare = sections.length > 0 && sections.length <= rows.length * 0.3
  return rare && !column(sheet, 'group') ? new Set(sections.map((row) => row.number)) : new Set()
}

/** Turns the sheets the user chose to import into goals, tasks and time entries. */
export function extract(
  analysis: WorkbookAnalysis,
  kinds: ImportKinds = defaultKinds(analysis),
): Extraction {
  const goals = new Map<string, ExtractedGoal>()
  const lookup = new Map<string, string>()
  const lists = new Map<string, ExtractedTask[]>()
  const tasks: ExtractedTask[] = []
  const tracks = new Map<string, ExtractedTrack>()
  const entries: ExtractedEntry[] = []
  const notes: ExtractedNote[] = []
  const yields: Record<string, SheetYield> = {}

  const chosen = (kind: ImportKind) =>
    analysis.sheets.filter((sheet) => sheet.table && kinds[sheet.name] === kind)
  const tally = (sheet: string) => (yields[sheet] ??= { goals: 0, tasks: 0, tracks: 0, days: 0 })

  function addGoal(goal: ExtractedGoal, sheet: string): void {
    goals.set(goal.key, goal)
    lookup.set(goal.key, goal.key)
    lookup.set(normalize(goal.title), goal.key)
    tally(sheet).goals++
  }

  function goalFor(name: string, sheet: string): string {
    const key = lookup.get(normalize(name))
    if (key) return key
    addGoal(
      {
        key: normalize(name),
        code: null,
        title: name,
        outcome: null,
        window: null,
        details: [],
        source: null,
      },
      sheet,
    )
    return normalize(name)
  }

  for (const sheet of chosen('goals')) {
    const title = column(sheet, 'title', 'key')
    const key = column(sheet, 'key', 'title')
    const outcome = column(sheet, 'outcome')
    const when = column(sheet, 'window', 'due')
    const extra = columns(sheet, ...DETAIL_ROLES).filter(
      (col) => col !== title && col !== key && col !== outcome,
    )
    const listColumns = columns(sheet, 'list')

    for (const row of sheet.table?.rows ?? []) {
      const name = text(row, title)
      const keyText = text(row, key) || name
      if (!name || lookup.has(normalize(keyText))) continue

      const goal: ExtractedGoal = {
        key: normalize(keyText),
        code: key !== title ? keyText : null,
        title: name,
        outcome: text(row, outcome) || null,
        window: window(row, when),
        details: details(row, extra),
        source: { sheet: sheet.name, row: row.number },
      }
      addGoal(goal, sheet.name)

      const items = listColumns.flatMap((col) =>
        splitList(text(row, col)).map((item) => ({ item, tag: col.label })),
      )
      lists.set(
        goal.key,
        items.map(({ item, tag }) => ({
          goalKey: goal.key,
          title: capitalize(item),
          tags: [tag],
          notes: null,
          due: goal.window?.end ?? null,
          done: false,
          completedOn: null,
          details: [],
          source: { sheet: sheet.name, row: row.number },
        })),
      )
    }
  }

  for (const sheet of chosen('tasks')) {
    const rows = sheet.table?.rows ?? []
    const title = column(sheet, 'title', 'key')
    const group = column(sheet, 'group')
    const done = column(sheet, 'done')
    const status = column(sheet, 'status')
    const completed = column(sheet, 'completed')
    const due = column(sheet, 'due')
    const when = column(sheet, 'window')
    const tagColumns = columns(sheet, 'tag')
    const noteColumns = columns(sheet, 'notes')
    const extra = columns(sheet, 'detail', 'list', 'outcome', 'key').filter((col) => col !== title)
    const sections = sectionRows(sheet, rows)
    let section: string | null = null

    for (const row of rows) {
      if (sections.has(row.number)) {
        section = cellText(row.cells.find(Boolean))
        continue
      }
      const name = text(row, title)
      if (!name) continue

      const completedOn = date(row, completed)
      const checked = isChecked(cell(row, done)) ?? isChecked(cell(row, status))
      const tags = [...new Set(tagColumns.map((col) => text(row, col)).filter(Boolean))]
      const note = noteColumns
        .map((col) => text(row, col))
        .filter(Boolean)
        .join('\n')

      tasks.push({
        goalKey: goalFor(text(row, group) || section || sheet.name, sheet.name),
        title: name,
        tags,
        notes: note || null,
        due: date(row, due) ?? window(row, when)?.end ?? null,
        done: checked ?? completedOn !== null,
        completedOn,
        details: details(row, extra),
        source: { sheet: sheet.name, row: row.number },
      })
      tally(sheet.name).tasks++
    }
  }

  for (const sheet of chosen('log')) {
    const day = column(sheet, 'date')
    const metrics = columns(sheet, 'metric')
    const context = columns(sheet, 'notes', 'detail', 'list', 'tag', 'status')

    for (const metric of metrics) {
      const key = normalize(metric.label)
      if (tracks.has(key)) continue
      tracks.set(key, { key, name: metric.label, dailyTarget: metric.target })
      tally(sheet.name).tracks++
    }

    for (const row of sheet.table?.rows ?? []) {
      const iso = date(row, day)
      if (!iso) continue
      tally(sheet.name).days++

      for (const metric of metrics) {
        const value = cell(row, metric)
        if (value?.kind !== 'number' || value.value <= 0) continue
        const minutes = Math.round(value.value * (metric.hours ? 60 : 1))
        entries.push({ trackKey: normalize(metric.label), date: iso, minutes })
      }
      for (const col of context) {
        const value = text(row, col)
        if (value) notes.push({ date: iso, label: col.label, value })
      }
    }
  }

  // A goal sheet with no matching tasks can still list its own work, e.g. "Focus: A, B, C".
  const withTasks = new Set(tasks.map((task) => task.goalKey))
  for (const [key, derived] of lists) {
    if (withTasks.has(key) || derived.length === 0) continue
    tasks.push(...derived)
    const sheet = derived[0]?.source.sheet
    if (sheet) tally(sheet).tasks += derived.length
  }

  return { goals: [...goals.values()], tasks, tracks: [...tracks.values()], entries, notes, yields }
}
