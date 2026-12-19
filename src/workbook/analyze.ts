import { assignRoles, profileColumns, type ColumnProfile } from './columns.ts'
import { findTable, type Table } from './table.ts'
import { columnLetter, normalize } from './text.ts'
import type { Sheet, Workbook } from './types.ts'
import { isCode, type Role } from './vocabulary.ts'

export type SheetKind =
  'tasks' | 'goals' | 'log' | 'reference' | 'empty' | 'hidden' | 'unstructured'

/** What the user can choose to do with a sheet in the import review. */
export type ImportKind = 'tasks' | 'goals' | 'log' | 'skip'

export interface AnalyzedColumn {
  /** Position within the table's columns. */
  position: number
  /** Spreadsheet column letter, e.g. "B". */
  letter: string
  header: string
  /** The header without a target suffix: "DSA (60)" becomes "DSA". */
  label: string
  role: Role
  /** Daily target in minutes for time columns. */
  target: number | null
  hours: boolean
}

export interface SheetAnalysis {
  name: string
  kind: SheetKind
  /** One sentence explaining the verdict, naming the columns it relied on. */
  reason: string
  options: ImportKind[]
  table: Table | null
  columns: AnalyzedColumn[]
  /** The sheet this one is linked to through goal names, if any. */
  linkedTo: string | null
}

export interface WorkbookAnalysis {
  fileName: string
  sheets: SheetAnalysis[]
}

interface Draft {
  name: string
  table: Table
  profiles: ColumnProfile[]
  roles: Role[]
  kind: SheetKind | null
  linkedTo: string | null
  /** For goal sheets, the task column whose values matched the key. */
  linkedBy: string | null
}

const TIME_HEADER = /\b(mins?|minutes|hours?|hrs?|time|duration|spent)\b/i

const quote = (text: string) => `“${text}”`

function list(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}

function toColumns(profiles: ColumnProfile[], roles: Role[]): AnalyzedColumn[] {
  return profiles.map((profile, i) => ({
    position: profile.position,
    letter: columnLetter(profile.column),
    header: profile.header,
    label: profile.label,
    role: roles[i] ?? 'detail',
    target: profile.target,
    hours: profile.hours,
  }))
}

function settled(
  name: string,
  kind: SheetKind,
  reason: string,
  table: Table | null = null,
  columns: AnalyzedColumn[] = [],
): SheetAnalysis {
  return { name, kind, reason, options: [], table, columns, linkedTo: null }
}

function draftSheet(sheet: Sheet): Draft | SheetAnalysis {
  if (sheet.hidden) {
    return settled(sheet.name, 'hidden', 'Hidden sheet. These usually hold dropdown options.')
  }

  const table = findTable(sheet)
  if (!table) {
    return settled(
      sheet.name,
      'unstructured',
      'No header row, so this reads as notes or a summary.',
    )
  }

  const profiles = profileColumns(table)
  const roles = assignRoles(profiles, table.rows.length)
  if (table.rows.length === 0) {
    return settled(
      sheet.name,
      'empty',
      'Only a header row so far.',
      table,
      toColumns(profiles, roles),
    )
  }
  return { name: sheet.name, table, profiles, roles, kind: null, linkedTo: null, linkedBy: null }
}

/** A dated row per day with at least one column of minutes or hours. */
function markLog(draft: Draft): void {
  const rows = draft.table.rows.length
  const date = draft.profiles.find(
    (profile) => profile.dates >= rows * 0.8 && profile.distinct === profile.filled,
  )
  if (!date) return

  const metrics = draft.profiles.filter((profile, i) => {
    const role = draft.roles[i]
    if (profile === date || role === 'index' || role === 'total') return false
    return (
      profile.target !== null || (TIME_HEADER.test(profile.header) && profile.texts.length === 0)
    )
  })
  if (metrics.length === 0) return

  draft.kind = 'log'
  draft.roles = draft.roles.map((role) => (role === 'title' ? 'detail' : role))
  draft.roles[date.position] = 'date'
  for (const metric of metrics) draft.roles[metric.position] = 'metric'
}

/** A goal sheet with a column of short codes ("Phase 1", "M2") is keyed by it. */
function markCodeKey(draft: Draft): void {
  if (draft.roles.includes('key')) return
  const codes = draft.profiles.find(
    (profile, i) =>
      draft.roles[i] !== 'title' &&
      profile.texts.length >= 2 &&
      profile.distinct === profile.filled &&
      profile.texts.filter(isCode).length >= profile.texts.length * 0.8,
  )
  if (codes) draft.roles[codes.position] = 'key'
}

function markRotation(draft: Draft): void {
  const weekdays = draft.profiles.find((profile) => profile.weekdays >= 0.85)
  if (weekdays && draft.table.rows.length <= 14) draft.kind = 'reference'
}

function textValues(profile: ColumnProfile): Set<string> {
  return new Set(profile.texts.map(normalize))
}

/**
 * When a task sheet's grouping column ("Track") uses the values of another
 * sheet's unique column ("Phase"), that other sheet describes the goals.
 */
function linkGoals(drafts: Draft[]): void {
  for (const tasks of drafts) {
    if (tasks.kind) continue

    let best: { goals: Draft; key: ColumnProfile; via: ColumnProfile; score: number } | null = null
    const groupings = tasks.profiles.filter((profile, i) => {
      const role = tasks.roles[i]
      return (role === 'group' || role === 'tag') && profile.texts.length > 0
    })

    for (const via of groupings) {
      const values = textValues(via)
      for (const goals of drafts) {
        if (goals === tasks || goals.kind === 'log' || goals.kind === 'reference') continue
        for (const key of goals.profiles) {
          if (key.texts.length < 2 || key.distinct !== key.filled) continue
          const keys = textValues(key)
          const overlap = [...keys].filter((value) => values.has(value)).length
          const score = overlap / keys.size
          if (overlap >= 2 && score >= 0.6 && (!best || score > best.score)) {
            best = { goals, key, via, score }
          }
        }
      }
    }
    if (!best) continue

    const { goals, key, via } = best
    goals.kind = 'goals'
    goals.linkedTo = tasks.name
    goals.linkedBy = via.header
    if (goals.roles[key.position] !== 'title') goals.roles[key.position] = 'key'

    tasks.linkedTo = goals.name
    tasks.roles = tasks.roles.map((role, i) => {
      if (i === via.position) return 'group'
      return role === 'group' ? 'tag' : role
    })
  }
}

function header(draft: Draft, role: Role): string | null {
  const i = draft.roles.indexOf(role)
  return i >= 0 ? (draft.profiles[i]?.header ?? null) : null
}

function classify(draft: Draft): { kind: SheetKind; reason: string } {
  const title = header(draft, 'title')
  const has = (role: Role) => draft.roles.includes(role)

  if (draft.kind === 'log') {
    const names = draft.profiles.filter((_, i) => draft.roles[i] === 'metric').map((p) => p.label)
    return { kind: 'log', reason: `One row per day, logging time for ${list(names)}.` }
  }

  if (draft.kind === 'reference') {
    return { kind: 'reference', reason: 'A weekday rotation, kept for reference.' }
  }

  if (draft.kind === 'goals') {
    const key = header(draft, 'key') ?? title ?? ''
    const by = draft.linkedBy ?? ''
    return {
      kind: 'goals',
      reason: `${quote(key)} matches ${quote(by)} in ${draft.linkedTo}, so each row is a goal.`,
    }
  }

  if (!title) {
    return { kind: 'reference', reason: 'No column of names to turn into tasks.' }
  }

  const window = header(draft, 'window')
  const outcome = header(draft, 'outcome')
  if (outcome || (window && !has('status') && !has('done'))) {
    const evidence = outcome
      ? `an outcome in ${quote(outcome)}`
      : `a time window in ${quote(window ?? '')}`
    return {
      kind: 'goals',
      reason: `Each row is a goal named in ${quote(title)}, with ${evidence}.`,
    }
  }

  const group = header(draft, 'group')
  const done = header(draft, 'done')
  const status = header(draft, 'status')
  const completed = header(draft, 'completed')
  const due = header(draft, 'due')
  if (group || done || status || completed || due) {
    const parts = [`Each row is a task named in ${quote(title)}`]
    if (group) parts.push(`grouped by ${quote(group)}`)
    if (done) parts.push(`ticked off in ${quote(done)}`)
    else if (status) parts.push(`with progress in ${quote(status)}`)
    else if (completed) parts.push(`with completion dates in ${quote(completed)}`)
    else if (due) parts.push(`due by ${quote(due)}`)
    return { kind: 'tasks', reason: `${parts.join(', ')}.` }
  }

  return {
    kind: 'reference',
    reason: 'No status, dates or grouping, so nothing here reads as a task.',
  }
}

function finish(draft: Draft): SheetAnalysis {
  const { kind, reason } = classify(draft)
  if (kind === 'goals') markCodeKey(draft)
  const canBeTasks = draft.roles.includes('title') || draft.roles.includes('key')
  const options: ImportKind[] =
    kind === 'log' ? ['log', 'skip'] : canBeTasks ? ['tasks', 'goals', 'skip'] : []

  return {
    name: draft.name,
    kind,
    reason,
    options,
    table: draft.table,
    columns: toColumns(draft.profiles, draft.roles),
    linkedTo: draft.linkedTo,
  }
}

/**
 * Reads every sheet, finds its table, gives each column a role and decides
 * whether the rows are tasks, goals, a time log or just reference material.
 */
export function analyzeWorkbook(workbook: Workbook): WorkbookAnalysis {
  const results = workbook.sheets.map(draftSheet)
  const drafts = results.filter((result): result is Draft => 'profiles' in result)

  drafts.forEach(markLog)
  drafts.filter((draft) => !draft.kind).forEach(markRotation)
  linkGoals(drafts)

  return {
    fileName: workbook.fileName,
    sheets: results.map((result) => ('profiles' in result ? finish(result) : result)),
  }
}
