import type { ImportKinds, Extraction } from '../workbook/extract.ts'
import type { WorkbookAnalysis } from '../workbook/analyze.ts'
import { normalize } from '../workbook/text.ts'
import type {
  Change,
  DayNote,
  Goal,
  Records,
  Source,
  SourceSheet,
  Task,
  TimeEntry,
  Track,
} from './types.ts'

export interface PlanOptions {
  now?: Date
  createId?: () => string
}

export interface ImportPlan {
  source: Source
  change: Change
  /** True when this replaces an earlier import of a file with the same name. */
  replaced: boolean
}

export function sheetSummary(
  analysis: WorkbookAnalysis,
  kinds: ImportKinds,
  extraction: Extraction,
): SourceSheet[] {
  return analysis.sheets.map(({ name }) => ({
    name,
    kind: kinds[name] ?? 'skip',
    ...(extraction.yields[name] ?? { goals: 0, tasks: 0, tracks: 0, days: 0 }),
  }))
}

export function findPreviousImport(records: Records, fileName: string): Source | null {
  return Object.values(records.sources).find((source) => source.fileName === fileName) ?? null
}

function ownedBy<T extends { sourceId: string | null }>(
  items: Record<string, T>,
  sourceId?: string,
) {
  return sourceId ? Object.values(items).filter((item) => item.sourceId === sourceId) : []
}

function taskKey(goalKey: string, title: string): string {
  return `${goalKey}\u0000${normalize(title)}`
}

/**
 * Turns extracted records into a change set. Re-importing a file with the same
 * name updates what came from it: goals, tasks and tracks are matched by name
 * and keep their ids, ticked-off tasks stay ticked, time edited in Senrigan
 * wins over the sheet, and rows that disappeared from the sheet are removed.
 */
export function planImport(
  fileName: string,
  sheets: SourceSheet[],
  extraction: Extraction,
  records: Records,
  { now = new Date(), createId = () => crypto.randomUUID() }: PlanOptions = {},
): ImportPlan {
  const previous = findPreviousImport(records, fileName)
  const sourceId = previous?.id ?? createId()
  const source: Source = { id: sourceId, fileName, importedAt: now.toISOString(), sheets }

  const oldGoals = ownedBy(records.goals, previous?.id)
  const oldGoalsByKey = new Map(oldGoals.map((goal) => [goal.key, goal]))
  const goals: Goal[] = extraction.goals.map((goal, order) => ({
    id: oldGoalsByKey.get(goal.key)?.id ?? createId(),
    sourceId,
    key: goal.key,
    code: goal.code,
    title: goal.title,
    outcome: goal.outcome,
    window: goal.window,
    details: goal.details,
    order,
  }))
  const goalIds = new Map(goals.map((goal) => [goal.key, goal.id]))

  const oldGoalKeys = new Map(oldGoals.map((goal) => [goal.id, goal.key]))
  const oldTasks = new Map(
    ownedBy(records.tasks, previous?.id).map((task) => [
      taskKey(oldGoalKeys.get(task.goalId ?? '') ?? '', task.title),
      task,
    ]),
  )
  const positions = new Map<string, number>()
  const tasks: Task[] = extraction.tasks.map((task) => {
    const order = positions.get(task.goalKey) ?? 0
    positions.set(task.goalKey, order + 1)
    const old = oldTasks.get(taskKey(task.goalKey, task.title))
    const done = task.done || (old?.done ?? false)
    return {
      id: old?.id ?? createId(),
      sourceId,
      goalId: goalIds.get(task.goalKey) ?? null,
      title: task.title,
      tags: task.tags,
      notes: task.notes,
      due: task.due,
      details: task.details,
      done,
      completedOn: done ? (old?.completedOn ?? task.completedOn) : null,
      order,
      createdAt: old?.createdAt ?? now.toISOString(),
    }
  })

  const oldTracks = ownedBy(records.tracks, previous?.id)
  const oldTracksByKey = new Map(oldTracks.map((track) => [normalize(track.name), track]))
  const trackIds = new Map<string, string>()
  const tracks: Track[] = extraction.tracks.map((track, order) => {
    const id = oldTracksByKey.get(track.key)?.id ?? createId()
    trackIds.set(track.key, id)
    return { id, sourceId, name: track.name, dailyTarget: track.dailyTarget, order }
  })

  const minutes = new Map<string, TimeEntry>()
  for (const entry of extraction.entries) {
    const trackId = trackIds.get(entry.trackKey)
    if (!trackId) continue
    const id = `${trackId}:${entry.date}`
    if (records.timeEntries[id]?.sourceId === null) continue
    const total = (minutes.get(id)?.minutes ?? 0) + entry.minutes
    minutes.set(id, { id, trackId, date: entry.date, minutes: total, sourceId })
  }
  const timeEntries = [...minutes.values()]

  const notes = new Map<string, DayNote>()
  for (const note of extraction.notes) {
    const id = `${sourceId}:${note.date}:${note.label}`
    notes.set(id, { id, sourceId, ...note })
  }
  const dayNotes = [...notes.values()]

  const stale = <T extends { id: string }>(old: T[], next: T[]) => {
    const keep = new Set(next.map((item) => item.id))
    return old.filter((item) => !keep.has(item.id)).map((item) => item.id)
  }
  const removedGoals = new Set(stale(oldGoals, goals))
  const removedTracks = new Set(stale(oldTracks, tracks))
  const keptEntries = new Set(timeEntries.map((entry) => entry.id))
  const removedEntries = Object.values(records.timeEntries)
    .filter(
      (entry) =>
        (previous && entry.sourceId === previous.id && !keptEntries.has(entry.id)) ||
        removedTracks.has(entry.trackId),
    )
    .map((entry) => entry.id)

  return {
    source,
    replaced: previous !== null,
    change: {
      put: {
        sources: [source],
        goals,
        tasks: [...tasks, ...releaseTasks(records, removedGoals)],
        tracks,
        timeEntries,
        dayNotes,
      },
      delete: {
        goals: [...removedGoals],
        tasks: stale(ownedBy(records.tasks, previous?.id), tasks),
        tracks: [...removedTracks],
        timeEntries: removedEntries,
        dayNotes: stale(ownedBy(records.dayNotes, previous?.id), dayNotes),
      },
    },
  }
}

/** Tasks added in Senrigan outlive the goals they were filed under. */
function releaseTasks(records: Records, removedGoals: Set<string>): Task[] {
  return Object.values(records.tasks)
    .filter((task) => task.sourceId === null && task.goalId && removedGoals.has(task.goalId))
    .map((task) => ({ ...task, goalId: null }))
}

/** Everything that came from a file, so it can be removed in one transaction. */
export function planRemoval(sourceId: string, records: Records): Change {
  const ids = <T extends { id: string }>(items: T[]) => items.map((item) => item.id)
  const goals = new Set(ids(ownedBy(records.goals, sourceId)))
  const tracks = new Set(ids(ownedBy(records.tracks, sourceId)))

  return {
    put: { tasks: releaseTasks(records, goals) },
    delete: {
      sources: [sourceId],
      goals: [...goals],
      tasks: ids(ownedBy(records.tasks, sourceId)),
      tracks: [...tracks],
      timeEntries: ids(
        Object.values(records.timeEntries).filter(
          (entry) => entry.sourceId === sourceId || tracks.has(entry.trackId),
        ),
      ),
      dayNotes: ids(ownedBy(records.dayNotes, sourceId)),
    },
  }
}
