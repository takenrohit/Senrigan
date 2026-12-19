import { describe, expect, it } from 'vitest'
import { describeGoalState, goalState } from './goals.ts'
import type { Goal } from './types.ts'

const goal = (window: Goal['window']): Goal => ({
  id: 'g',
  sourceId: null,
  key: 'g',
  code: null,
  title: 'Goal',
  outcome: null,
  window,
  details: [],
  order: 0,
})

const december = goal({ start: '2026-12-17', end: '2026-12-31', label: 'Dec 17–31, 2026' })
const open = goal({ start: '2027-08-01', end: null, label: 'Aug 2027 onwards' })
const progress = (done: number, total: number) => ({ done, total, ratio: total ? done / total : 0 })

describe('goalState', () => {
  it.each([
    [december, progress(2, 10), '2026-12-19', 'current', '12 days left'],
    [december, progress(2, 10), '2026-12-31', 'current', 'Ends today'],
    [december, progress(0, 10), '2026-12-16', 'upcoming', 'Starts tomorrow'],
    [december, progress(9, 10), '2027-01-03', 'overdue', '3 days past its window'],
    [december, progress(10, 10), '2027-01-03', 'done', 'Done'],
    [open, progress(0, 9), '2027-09-01', 'current', 'Now'],
    [open, progress(0, 9), '2027-07-01', 'upcoming', 'Starts in 31 days'],
    [goal(null), progress(1, 9), '2027-01-01', 'started', 'In progress'],
    [goal(null), progress(0, 9), '2027-01-01', 'idle', 'Not started'],
    [goal(null), progress(0, 0), '2027-01-01', 'idle', 'Not started'],
  ])('%#: %s', (subject, done, today, kind, label) => {
    const state = goalState(subject, done, today)
    expect(state.kind).toBe(kind)
    expect(describeGoalState(state)).toBe(label)
  })
})
