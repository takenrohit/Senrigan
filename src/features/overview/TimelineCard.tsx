import { useCallback, useMemo, useState } from 'react'
import type { Activity } from '../../data/activity.ts'
import type { DayNote, Goal } from '../../data/types.ts'
import { addDays, type ISODate } from '../../lib/dates.ts'
import { formatMinutes, plural, truncate } from '../../lib/format.ts'
import { Card } from '../../ui/Card.tsx'
import { Segmented } from '../../ui/Segmented.tsx'
import { formatAxisMinutes, niceMinutes } from '../../ui/scale.ts'
import {
  Timeline,
  type TimelineAxis,
  type TimelineBand,
  type TimelinePoint,
} from '../../ui/Timeline.tsx'
import type { Metric } from './ActivityCard.tsx'
import styles from './TimelineCard.module.css'

type Range = '30' | '90' | '365'

const RANGES: { value: Range; label: string }[] = [
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '365', label: 'Year' },
]

const LISTED = 3

interface TimelineCardProps {
  activity: Activity
  today: ISODate
  metric: Metric
  dailyTarget: number | null
  goals: Goal[]
  dayNotes: DayNote[]
}

/** Recent days as a line, with the goal windows behind it and each day's context on hover. */
export function TimelineCard({
  activity,
  today,
  metric,
  dailyTarget,
  goals,
  dayNotes,
}: TimelineCardProps) {
  const [range, setRange] = useState<Range>('30')
  const days = Number(range)

  const points = useMemo<TimelinePoint[]>(
    () =>
      Array.from({ length: days }, (_, i) => {
        const date = addDays(today, i - days + 1)
        const day = activity.get(date)
        return { date, value: (metric === 'tasks' ? day?.tasks : day?.minutes) ?? 0 }
      }),
    [activity, today, days, metric],
  )

  const bands = useMemo<TimelineBand[]>(
    () =>
      goals.flatMap((goal) =>
        goal.window
          ? [
              {
                start: goal.window.start,
                end: goal.window.end ?? today,
                label: goal.code ?? goal.title,
              },
            ]
          : [],
      ),
    [goals, today],
  )

  const notes = useMemo(() => {
    const byDate = new Map<ISODate, DayNote[]>()
    for (const note of dayNotes) byDate.set(note.date, [...(byDate.get(note.date) ?? []), note])
    return byDate
  }, [dayNotes])

  // In the Time view, days with a ticked-off task get a dot on the baseline.
  const markers = useMemo(() => {
    if (metric !== 'time') return undefined
    return new Set([...activity].flatMap(([date, day]) => (day.tasks > 0 ? [date] : [])))
  }, [activity, metric])

  const formatValue = useCallback(
    (value: number) =>
      metric === 'time' ? formatMinutes(Math.round(value)) : plural(Math.round(value), 'task'),
    [metric],
  )

  // Whole hours for time, and an even task count so the middle line is a whole number.
  const axis = useMemo<TimelineAxis>(
    () =>
      metric === 'time'
        ? { max: niceMinutes, format: formatAxisMinutes }
        : { max: (value) => Math.max(2, 2 * Math.ceil(value / 2)), format: String },
    [metric],
  )

  const details = useCallback(
    ({ date, value }: TimelinePoint) => {
      const day = activity.get(date)
      const completed = day?.completed ?? []
      const goal = goals.find(
        (candidate) =>
          candidate.window &&
          candidate.window.start <= date &&
          (candidate.window.end === null || date <= candidate.window.end),
      )
      return (
        <>
          {metric === 'time' && dailyTarget && (
            <span className={styles.muted}>
              {Math.round((value / dailyTarget) * 100)}% of the {dailyTarget}-minute target
            </span>
          )}
          {metric === 'time' && completed.length > 0 && (
            <span className={styles.muted}>{plural(completed.length, 'task')} done</span>
          )}
          {completed.length > 0 && (
            <ul className={styles.tasks}>
              {completed.slice(0, LISTED).map((task) => (
                <li key={task.id}>{truncate(task.title, 40)}</li>
              ))}
              {completed.length > LISTED && <li>and {completed.length - LISTED} more</li>}
            </ul>
          )}
          {goal && (
            <span className={styles.context}>
              {goal.code ? `${goal.code} · ` : ''}
              {truncate(goal.title, 36)}
            </span>
          )}
          {notes.get(date)?.map((note) => (
            <span key={note.id} className={styles.context}>
              <span className={styles.muted}>{note.label}:</span> {note.value}
            </span>
          ))}
        </>
      )
    },
    [activity, goals, notes, metric, dailyTarget],
  )

  return (
    <Card
      title="Timeline"
      actions={
        <Segmented<Range> label="Range" value={range} options={RANGES} onChange={setRange} />
      }
    >
      <Timeline
        points={points}
        label={metric === 'time' ? 'Minutes logged per day' : 'Tasks done per day'}
        formatValue={formatValue}
        axis={axis}
        target={metric === 'time' ? dailyTarget : null}
        bands={bands}
        markers={markers}
        details={details}
      />
    </Card>
  )
}
