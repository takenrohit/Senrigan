import { daysBetween, type ISODate } from '../lib/dates.ts'
import { plural } from '../lib/format.ts'
import type { Progress } from './selectors.ts'
import type { Goal } from './types.ts'

export type GoalState =
  | { kind: 'done' }
  /** Today falls inside the goal's window. `daysLeft` is null for open-ended windows. */
  | { kind: 'current'; daysLeft: number | null }
  | { kind: 'upcoming'; startsIn: number }
  | { kind: 'overdue'; daysOver: number }
  | { kind: 'started' }
  | { kind: 'idle' }

export function goalState(goal: Goal, progress: Progress, today: ISODate): GoalState {
  if (progress.total > 0 && progress.done === progress.total) return { kind: 'done' }

  const { window } = goal
  if (window) {
    if (today < window.start)
      return { kind: 'upcoming', startsIn: daysBetween(today, window.start) }
    if (window.end === null || today <= window.end) {
      return { kind: 'current', daysLeft: window.end ? daysBetween(today, window.end) : null }
    }
    return { kind: 'overdue', daysOver: daysBetween(window.end, today) }
  }
  return progress.done > 0 ? { kind: 'started' } : { kind: 'idle' }
}

export function describeGoalState(state: GoalState): string {
  switch (state.kind) {
    case 'done':
      return 'Done'
    case 'current':
      if (state.daysLeft === null) return 'Now'
      return state.daysLeft === 0 ? 'Ends today' : `${plural(state.daysLeft, 'day')} left`
    case 'upcoming':
      return state.startsIn === 1 ? 'Starts tomorrow' : `Starts in ${plural(state.startsIn, 'day')}`
    case 'overdue':
      return `${plural(state.daysOver, 'day')} past its window`
    case 'started':
      return 'In progress'
    case 'idle':
      return 'Not started'
  }
}
