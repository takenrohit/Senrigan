import { normalize } from './text.ts'

/** What a column holds, as far as importing is concerned. */
export type Role =
  | 'title'
  | 'key'
  | 'group'
  | 'status'
  | 'done'
  | 'due'
  | 'window'
  | 'completed'
  | 'tag'
  | 'notes'
  | 'outcome'
  | 'progress'
  | 'date'
  | 'metric'
  | 'total'
  | 'index'
  | 'list'
  | 'detail'

/**
 * Header patterns, checked in order. Earlier rules win, which is how
 * "Done when" becomes an outcome rather than a done checkbox.
 */
const headerRules: [Role, RegExp][] = [
  ['index', /^(#|no\.?|s\.? ?no\.?|sr\.? ?no\.?|sl\.? ?no\.?|id|order|seq|serial|index|row)$/],
  [
    'outcome',
    /\b(done when|definition of done|outcome|success criteria|exit criteria|acceptance criteria|deliverables?|expected result)\b/,
  ],
  [
    'completed',
    /\b(date (solved|completed|done|finished|closed)|(solved|completed|done|finished|closed) (on|at|date)|completion date)\b/,
  ],
  ['done', /^(done|complete|completed|finished|solved|achieved|checked|check|tick|✓|✔|✅)$/],
  ['progress', /\bprogress\b|% ?(done|complete)|\bpercent|\bcompletion\b/],
  ['status', /\b(status|state)\b/],
  ['due', /\b(due|deadline|target date|by when|end date|finish by|eta)\b/],
  ['window', /\b(window|timeline|time ?frame|period|month|quarter|schedule|when)\b/],
  ['total', /^(total|sum|grand total)\b/],
  ['notes', /\b(notes?|comments?|remarks?|descriptions?|details|context)\b/],
  [
    'tag',
    /\b(kinds?|types?|tags?|labels?|priority|priorities|difficulty|levels?|importance|severity|urgency|effort|size)\b/,
  ],
  [
    'group',
    /\b(phases?|tracks?|sections?|categor(y|ies)|modules?|areas?|patterns?|epics?|milestones?|sprints?|weeks?|themes?|workstreams?|streams?|groups?|chapters?|units?|projects?|courses?)\b/,
  ],
  [
    'title',
    /\b(tasks?|items?|titles?|names?|topics?|problems?|todos?|to-dos?|actions?|changes?|objectives?|steps?|subjects?|features?|stor(y|ies)|requirements?|activit(y|ies)|goals?|what)\b/,
  ],
  ['date', /^(date|day|on)$|\bdate\b/],
]

/** "DSA (60)" carries a daily target of 60; "Study (1.5 h)" one of 90 minutes. */
const TARGET = /\s*\((\d+(?:\.\d+)?)\s*(m|mins?|minutes|h|hrs?|hours)?\)\s*$/i
const HOURS = /\b(h|hrs?|hours)\b/i

export interface HeaderInfo {
  /** The header without its target, e.g. "DSA". */
  label: string
  /** Daily target in minutes, if the header gives one. */
  target: number | null
  /** Whether values in this column are hours rather than minutes. */
  hours: boolean
  /** The role the header suggests, before looking at any values. */
  role: Role | null
}

export function readHeader(header: string): HeaderInfo {
  const target = TARGET.exec(header)
  const label = header.replace(TARGET, '').trim() || header
  const hours = HOURS.test(target?.[2] ?? '') || HOURS.test(label)
  const key = normalize(label).replace(/[:?]+$/, '')
  const role = headerRules.find(([, pattern]) => pattern.test(key))?.[0] ?? null

  return {
    label,
    target: target ? Math.round(Number(target[1]) * (hours ? 60 : 1)) : null,
    hours,
    role,
  }
}

const DONE_WORDS = [
  'done',
  'complete',
  'completed',
  'finished',
  'closed',
  'merged',
  'resolved',
  'solved',
  'achieved',
  'shipped',
  'delivered',
]

const OPEN_WORDS = [
  'not started',
  'todo',
  'to do',
  'to-do',
  'planned',
  'pending',
  'open',
  'backlog',
  'new',
  'next',
  'in progress',
  'doing',
  'wip',
  'started',
  'ongoing',
  'active',
  'in review',
  'review',
  'submitted',
  'testing',
  'blocked',
  'on hold',
  'waiting',
  'stuck',
  'paused',
  'attempted',
  'revisit',
  'need revisit',
  'needs revisit',
  'later',
  'cancelled',
  'canceled',
  'dropped',
  'skipped',
]

/** Marks people use in a done column: ticks, crosses and yes/no. */
const DONE_MARKS = ['yes', 'y', 'true', 'x', '✓', '✔', '✅', '100%']
const OPEN_MARKS = ['no', 'n', 'false', '0%']

const doneSet = new Set([...DONE_WORDS, ...DONE_MARKS])
const statusSet = new Set([...DONE_WORDS, ...OPEN_WORDS])
const markSet = new Set([...DONE_MARKS, ...OPEN_MARKS])

export function isDone(value: string): boolean {
  return doneSet.has(normalize(value))
}

/** True for words like "In progress" or "Not collected"; false for bare yes/no marks. */
export function isStatusWord(value: string): boolean {
  const key = normalize(value)
  return statusSet.has(key) || /^not [a-z]+$/.test(key)
}

export function isDoneMark(value: string): boolean {
  return markSet.has(normalize(value))
}

const WEEKDAYS = /^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|sday|nesday|rsday|urday)?$/

export function isWeekday(value: string): boolean {
  return WEEKDAYS.test(normalize(value))
}

/** "Total" or "Grand total" rows summarise a table rather than belong to it. */
export function isTotalLabel(value: string): boolean {
  return /^(grand )?totals?:?$|^sum:?$|^overall:?$/.test(normalize(value))
}

/** Short identifiers such as "Phase 1", "M2" or "Week 3". */
export function isCode(value: string): boolean {
  return value.length <= 16 && /^\p{L}+[\s-]?\d+[a-z]?$/iu.test(value.trim())
}
