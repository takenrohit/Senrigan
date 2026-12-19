import type { ISODate } from '../lib/dates.ts'
import type { ImportKind } from '../workbook/analyze.ts'
import type { Detail } from '../workbook/extract.ts'

export type { Detail }

export interface TimeWindow {
  start: ISODate
  end: ISODate | null
  /** The window as the spreadsheet wrote it, e.g. "Dec 17–31, 2026". */
  label: string
}

export interface Goal {
  id: string
  sourceId: string | null
  /** Normalised name that re-imports use to recognise the same goal. */
  key: string
  code: string | null
  title: string
  outcome: string | null
  window: TimeWindow | null
  details: Detail[]
  /** Position within its source. */
  order: number
}

export interface Task {
  id: string
  sourceId: string | null
  goalId: string | null
  title: string
  tags: string[]
  notes: string | null
  due: ISODate | null
  details: Detail[]
  done: boolean
  /** Local date the task was ticked off, when known. */
  completedOn: ISODate | null
  /** Position within its goal. */
  order: number
  createdAt: string
}

export interface Track {
  id: string
  sourceId: string | null
  name: string
  /** Minutes per day. */
  dailyTarget: number | null
  order: number
}

/** Minutes logged against a track on one day. One entry per track and date. */
export interface TimeEntry {
  id: string
  trackId: string
  date: ISODate
  minutes: number
  /** `null` once the entry has been edited in Senrigan. */
  sourceId: string | null
}

export interface DayNote {
  id: string
  sourceId: string
  date: ISODate
  label: string
  value: string
}

export interface SourceSheet {
  name: string
  kind: ImportKind
  goals: number
  tasks: number
  tracks: number
  days: number
}

export interface Source {
  id: string
  fileName: string
  importedAt: string
  sheets: SourceSheet[]
}

export interface Collections {
  sources: Source
  goals: Goal
  tasks: Task
  tracks: Track
  timeEntries: TimeEntry
  dayNotes: DayNote
}

export type CollectionName = keyof Collections

export const collectionNames: CollectionName[] = [
  'sources',
  'goals',
  'tasks',
  'tracks',
  'timeEntries',
  'dayNotes',
]

export type Records = { [K in CollectionName]: Record<string, Collections[K]> }

/** A set of writes applied together: either all of them land or none do. */
export interface Change {
  put?: { [K in CollectionName]?: Collections[K][] }
  delete?: { [K in CollectionName]?: string[] }
}
