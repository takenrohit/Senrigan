import { useCallback, useMemo, useState } from 'react'
import { relativeLevels, targetLevels, totalOver, type Activity } from '../../data/activity.ts'
import type { ISODate } from '../../lib/dates.ts'
import { formatMinutes, plural } from '../../lib/format.ts'
import { Card } from '../../ui/Card.tsx'
import { Heatmap } from '../../ui/Heatmap.tsx'
import { Segmented } from '../../ui/Segmented.tsx'
import styles from './ActivityCard.module.css'

type Metric = 'tasks' | 'time'

const LEVELS = [0, 1, 2, 3, 4] as const

interface ActivityCardProps {
  activity: Activity
  today: ISODate
  /** Minutes per day across all tracks; enables the Time view when set. */
  dailyTarget: number | null
}

export function ActivityCard({ activity, today, dailyTarget }: ActivityCardProps) {
  const year = totalOver(activity, today, 365)
  const [metric, setMetric] = useState<Metric>(() =>
    dailyTarget !== null && year.minutes > 0 ? 'time' : 'tasks',
  )
  const showing = dailyTarget === null ? 'tasks' : metric

  const value = useCallback(
    (date: ISODate) => {
      const day = activity.get(date)
      return (showing === 'tasks' ? day?.tasks : day?.minutes) ?? 0
    },
    [activity, showing],
  )

  const level = useMemo(() => {
    if (showing === 'time' && dailyTarget) return targetLevels(dailyTarget)
    return relativeLevels([...activity.values()].map((day) => day.tasks))
  }, [activity, showing, dailyTarget])

  const describe = useCallback(
    (amount: number) => {
      if (showing === 'tasks') return amount ? `${plural(amount, 'task')} done` : 'No tasks done'
      return amount ? `${formatMinutes(amount)} logged` : 'No time logged'
    },
    [showing],
  )

  const summary =
    showing === 'tasks'
      ? `${plural(year.tasks, 'task')} done in the past year`
      : `${formatMinutes(year.minutes)} logged in the past year`

  return (
    <Card
      title="Activity"
      actions={
        dailyTarget !== null && (
          <Segmented<Metric>
            label="Show activity as"
            value={showing}
            options={[
              { value: 'tasks', label: 'Tasks' },
              { value: 'time', label: 'Time' },
            ]}
            onChange={setMetric}
          />
        )
      }
    >
      <Heatmap
        end={today}
        value={value}
        level={level}
        describe={describe}
        label={showing === 'tasks' ? 'Tasks done per day' : 'Time logged per day'}
      />
      <div className={styles.footer}>
        <span>{summary}</span>
        <span className={styles.legend} aria-hidden="true">
          Less
          {LEVELS.map((step) => (
            <i key={step} data-level={step} />
          ))}
          More
        </span>
      </div>
    </Card>
  )
}
