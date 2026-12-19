import { joinList, plural } from '../../lib/format.ts'
import type { AnalyzedColumn, ImportKind } from '../../workbook/analyze.ts'
import type { Extraction, SheetYield } from '../../workbook/extract.ts'

export const KIND_LABELS: Record<ImportKind, string> = {
  tasks: 'Tasks',
  goals: 'Goals',
  log: 'Time log',
  skip: 'Skip',
}

const SKIPPED = { text: 'skipped', muted: true }
const DETAIL = { text: 'detail', muted: true }
const RECALCULATED = { text: 'recalculated', muted: true }

/** What a column turns into, given what the sheet is imported as. */
export function roleLabel(
  column: AnalyzedColumn,
  kind: ImportKind,
): { text: string; muted: boolean } {
  const { role } = column
  if (role === 'index') return SKIPPED
  if (role === 'progress' || role === 'total') return RECALCULATED

  if (kind === 'log') {
    if (role === 'date') return { text: 'date', muted: false }
    if (role === 'metric') {
      const target = column.target ? `, ${column.target} min a day` : ''
      return { text: `minutes${target}`, muted: false }
    }
    return { text: 'day note', muted: false }
  }

  if (kind === 'goals') {
    const labels: Partial<Record<typeof role, string>> = {
      title: 'goal',
      key: 'goal key',
      window: 'time window',
      due: 'time window',
      outcome: 'outcome',
      list: 'list',
    }
    if (role === 'status' || role === 'done') return RECALCULATED
    const text = labels[role]
    return text ? { text, muted: false } : DETAIL
  }

  const labels: Partial<Record<typeof role, string>> = {
    title: 'task',
    group: 'goal',
    status: 'status',
    done: 'checkbox',
    due: 'due date',
    window: 'due date',
    completed: 'completed on',
    tag: 'tag',
    notes: 'notes',
  }
  const text = labels[role]
  return text ? { text, muted: false } : DETAIL
}

export function yieldText(kind: ImportKind, sheetYield: SheetYield | undefined): string {
  if (!sheetYield || kind === 'skip') return ''
  const { goals, tasks, tracks, days } = sheetYield
  switch (kind) {
    case 'tasks':
      return [plural(tasks, 'task'), goals > 0 && plural(goals, 'new goal')]
        .filter(Boolean)
        .join(' · ')
    case 'goals':
      return [plural(goals, 'goal'), tasks > 0 && plural(tasks, 'task')].filter(Boolean).join(' · ')
    case 'log':
      return `${plural(tracks, 'track')} · ${plural(days, 'day')}`
  }
}

/** "15 goals, 125 tasks and 4 time tracks", or an empty string. */
export function describeExtraction({ goals, tasks, tracks }: Extraction): string {
  const parts = [
    goals.length > 0 && plural(goals.length, 'goal'),
    tasks.length > 0 && plural(tasks.length, 'task'),
    tracks.length > 0 && plural(tracks.length, 'time track'),
  ]
  return joinList(parts.filter((part): part is string => Boolean(part)))
}
