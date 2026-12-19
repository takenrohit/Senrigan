import type { Goal, Source, Task } from './types.ts'

export interface GoalGroup {
  /** `null` for tasks that are not filed under any goal. */
  goal: Goal | null
  tasks: Task[]
  done: number
}

export interface Progress {
  done: number
  total: number
  /** 0 to 1; 0 when there are no tasks. */
  ratio: number
}

export function progressOf(tasks: Task[]): Progress {
  const done = tasks.filter((task) => task.done).length
  return { done, total: tasks.length, ratio: tasks.length ? done / tasks.length : 0 }
}

export function byPosition(a: Task, b: Task): number {
  return a.order - b.order || a.createdAt.localeCompare(b.createdAt)
}

/** Goals in import order (oldest file first, then sheet order). */
export function orderedGoals(goals: Record<string, Goal>, sources: Record<string, Source>): Goal[] {
  const importedAt = (goal: Goal) =>
    goal.sourceId ? (sources[goal.sourceId]?.importedAt ?? '') : ''
  return Object.values(goals).toSorted(
    (a, b) => importedAt(a).localeCompare(importedAt(b)) || a.order - b.order,
  )
}

/** Every goal with its tasks in position order, plus a group for tasks without a goal. */
export function groupTasks(
  goals: Record<string, Goal>,
  tasks: Record<string, Task>,
  sources: Record<string, Source>,
): GoalGroup[] {
  const byGoal = new Map<string | null, Task[]>()
  for (const task of Object.values(tasks)) {
    const key = task.goalId && goals[task.goalId] ? task.goalId : null
    byGoal.set(key, [...(byGoal.get(key) ?? []), task])
  }

  const group = (goal: Goal | null): GoalGroup => {
    const list = (byGoal.get(goal?.id ?? null) ?? []).toSorted(byPosition)
    return { goal, tasks: list, done: list.filter((task) => task.done).length }
  }

  const groups = orderedGoals(goals, sources).map(group)
  const loose = group(null)
  return loose.tasks.length > 0 ? [...groups, loose] : groups
}
