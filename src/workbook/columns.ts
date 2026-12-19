import type { Table } from './table.ts'
import { cellText, normalize, splitList } from './text.ts'
import type { Cell } from './types.ts'
import {
  isDone,
  isDoneMark,
  isStatusWord,
  isWeekday,
  readHeader,
  type HeaderInfo,
  type Role,
} from './vocabulary.ts'
import { parseWindow } from './window.ts'

export interface ColumnProfile extends HeaderInfo {
  /** Position within the table's columns. */
  position: number
  /** Zero-based spreadsheet column. */
  column: number
  header: string
  filled: number
  texts: string[]
  numbers: number
  booleans: number
  dates: number
  distinct: number
  averageLength: number
  /** Integers counting up by one, like a row number. */
  sequential: boolean
  /** Share of text values that are comma-separated lists. */
  lists: number
  statuses: number
  weekdays: number
  windows: number
}

/** "Docker, Compose, GitHub Actions" is a list; a sentence with commas is not. */
export function isList(text: string): boolean {
  const items = splitList(text)
  if (items.length < 3 || /[.!?]$/.test(text.trim())) return false
  const lengths = items.map((item) => item.length)
  const average = lengths.reduce((sum, length) => sum + length, 0) / items.length
  return (
    Math.max(...lengths) <= 40 && average <= 25 && !items.some((item) => /^(and|or) /i.test(item))
  )
}

function isSequential(values: number[]): boolean {
  return (
    values.length >= 2 &&
    values.every((value, i) => Number.isInteger(value) && (i === 0 || value === values[i - 1]! + 1))
  )
}

export function profileColumns(table: Table): ColumnProfile[] {
  return table.columns.map(({ index, header }, position) => {
    const cells = table.rows
      .map((row) => row.cells[position])
      .filter((cell): cell is Cell => Boolean(cell))
    const texts = cells.flatMap((cell) => (cell.kind === 'text' ? [cell.value] : []))
    const numbers = cells.flatMap((cell) => (cell.kind === 'number' ? [cell.value] : []))
    const share = (count: number) => (texts.length ? count / texts.length : 0)

    return {
      ...readHeader(header),
      position,
      column: index,
      header,
      filled: cells.length,
      texts,
      numbers: numbers.length,
      booleans: cells.filter((cell) => cell.kind === 'boolean').length,
      dates: cells.filter((cell) => cell.kind === 'date').length,
      distinct: new Set(cells.map((cell) => normalize(cellText(cell)))).size,
      averageLength: texts.reduce((sum, text) => sum + text.length, 0) / (texts.length || 1),
      sequential: numbers.length === cells.length && isSequential(numbers),
      lists: share(texts.filter(isList).length),
      statuses: share(texts.filter(isStatusWord).length),
      weekdays: share(texts.filter(isWeekday).length),
      windows: share(texts.filter((text) => parseWindow(text) !== null).length),
    }
  })
}

const ratio = (part: number, whole: number) => (whole ? part / whole : 0)

function mostlyText(profile: ColumnProfile): boolean {
  return ratio(profile.texts.length, profile.filled) >= 0.7
}

function repeats(profile: ColumnProfile): boolean {
  return profile.distinct < profile.filled && profile.distinct <= Math.ceil(profile.filled * 0.7)
}

/** Whether the values agree with what the header suggests. */
function fitsHeader(profile: ColumnProfile, role: Role): boolean {
  const { filled } = profile
  if (filled === 0) return role !== 'title' && role !== 'group'

  switch (role) {
    case 'title':
    case 'status':
    case 'tag':
    case 'notes':
    case 'outcome':
      return mostlyText(profile)
    case 'group':
      return mostlyText(profile) && repeats(profile)
    case 'done': {
      const checks = profile.texts.filter(
        (text) => isDoneMark(text) || isDone(text) || isStatusWord(text),
      )
      return ratio(profile.booleans + checks.length, filled) >= 0.8
    }
    case 'progress':
    case 'total':
      return ratio(profile.numbers, filled) >= 0.7
    case 'due':
    case 'completed':
    case 'date':
      return ratio(profile.dates, filled) >= 0.6
    case 'window':
      return ratio(profile.dates, filled) >= 0.6 || profile.windows >= 0.5
    case 'index':
      return profile.sequential || (mostlyText(profile) && profile.distinct === filled)
    default:
      return true
  }
}

function inferFromValues(profile: ColumnProfile): Role {
  const { filled } = profile
  if (filled === 0) return 'detail'
  if (profile.sequential) return 'index'
  if (ratio(profile.dates, filled) >= 0.8) return 'date'
  if (!mostlyText(profile)) return 'detail'
  if (profile.windows >= 0.6) return 'window'
  if (profile.statuses >= 0.6) return 'status'
  if (profile.lists >= 0.6) return 'list'
  return 'detail'
}

/** Roles a table can only have one of; later candidates are demoted. */
const SINGLE: Role[] = ['title', 'status', 'done', 'due', 'window', 'completed', 'progress', 'date']

function titleScore(profile: ColumnProfile, rowCount: number): number {
  const uniqueness = ratio(profile.distinct, profile.filled)
  const fill = ratio(profile.filled, rowCount)
  const length = profile.averageLength
  const fit = length >= 3 && length <= 60 ? 1 : length <= 100 ? 0.6 : 0.2
  return uniqueness * fill * fit - profile.position * 0.01
}

function isTitleCandidate(profile: ColumnProfile, rowCount: number): boolean {
  return (
    mostlyText(profile) &&
    ratio(profile.filled, rowCount) >= 0.6 &&
    ratio(profile.distinct, profile.filled) >= 0.7 &&
    profile.weekdays < 0.5
  )
}

/**
 * Gives every column one role. Headers are trusted when their values agree;
 * otherwise the values decide. A title column is picked even when no header
 * names one, so any table can be imported as tasks if the user asks.
 */
export function assignRoles(profiles: ColumnProfile[], rowCount: number): Role[] {
  const roles = profiles.map((profile) => {
    const suggested = profile.role
    return suggested && fitsHeader(profile, suggested) ? suggested : inferFromValues(profile)
  })

  // Keep the best-scoring title among header matches, then fall back to values.
  const titled = profiles.filter((_, i) => roles[i] === 'title')
  const candidates = titled.length
    ? titled
    : profiles.filter((profile, i) => roles[i] === 'detail' && isTitleCandidate(profile, rowCount))
  const title = candidates.toSorted((a, b) => titleScore(b, rowCount) - titleScore(a, rowCount))[0]
  profiles.forEach((profile, i) => {
    if (roles[i] === 'title' && profile !== title) roles[i] = 'detail'
  })
  if (title) roles[title.position] = 'title'

  // One grouping column; any others still say something useful as tags.
  const groups = profiles.filter((_, i) => roles[i] === 'group')
  const group = groups.toSorted((a, b) => a.distinct - b.distinct)[0]
  profiles.forEach((profile, i) => {
    if (roles[i] === 'group' && profile !== group) roles[i] = 'tag'
  })

  for (const role of SINGLE) {
    let seen = false
    roles.forEach((current, i) => {
      if (current !== role) return
      if (seen) roles[i] = 'detail'
      seen = true
    })
  }
  return roles
}
