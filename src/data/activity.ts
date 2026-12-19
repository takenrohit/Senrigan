import { addDays, type ISODate } from '../lib/dates.ts'
import type { Task, TimeEntry } from './types.ts'

export interface DayActivity {
  /** Tasks ticked off that day. */
  tasks: number
  /** Minutes logged across all tracks. */
  minutes: number
  completed: Task[]
}

export type Activity = ReadonlyMap<ISODate, DayActivity>

export function buildActivity(
  tasks: Record<string, Task>,
  timeEntries: Record<string, TimeEntry>,
): Activity {
  const days = new Map<ISODate, DayActivity>()
  const day = (date: ISODate) => {
    let entry = days.get(date)
    if (!entry) {
      entry = { tasks: 0, minutes: 0, completed: [] }
      days.set(date, entry)
    }
    return entry
  }

  for (const task of Object.values(tasks)) {
    if (!task.done || !task.completedOn) continue
    const entry = day(task.completedOn)
    entry.tasks++
    entry.completed.push(task)
  }
  for (const entry of Object.values(timeEntries)) {
    if (entry.minutes > 0) day(entry.date).minutes += entry.minutes
  }
  return days
}

function isActive(activity: Activity, date: ISODate): boolean {
  const day = activity.get(date)
  return day !== undefined && (day.tasks > 0 || day.minutes > 0)
}

/** Consecutive active days up to today, or up to yesterday if today hasn't started yet. */
export function streak(activity: Activity, today: ISODate): number {
  let date = isActive(activity, today) ? today : addDays(today, -1)
  let count = 0
  while (isActive(activity, date)) {
    count++
    date = addDays(date, -1)
  }
  return count
}

/** Totals over the `days` days ending on `end`, inclusive. */
export function totalOver(activity: Activity, end: ISODate, days: number) {
  let tasks = 0
  let minutes = 0
  for (let i = 0; i < days; i++) {
    const day = activity.get(addDays(end, -i))
    tasks += day?.tasks ?? 0
    minutes += day?.minutes ?? 0
  }
  return { tasks, minutes }
}

export type Level = 0 | 1 | 2 | 3 | 4

/** Four steps up to the busiest day, with a floor so a single task isn't the darkest cell. */
export function relativeLevels(values: Iterable<number>): (value: number) => Level {
  const max = Math.max(4, ...values)
  return (value) => (value <= 0 ? 0 : (Math.min(4, Math.ceil((value / max) * 4)) as Level))
}

/** Quarter, half and full share of a daily target. */
export function targetLevels(target: number): (value: number) => Level {
  return (value) => {
    if (value <= 0) return 0
    const share = value / target
    if (share < 0.25) return 1
    if (share < 0.5) return 2
    return share < 1 ? 3 : 4
  }
}
