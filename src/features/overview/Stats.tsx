import { streak, totalOver, type Activity } from '../../data/activity.ts'
import type { Task } from '../../data/types.ts'
import type { ISODate } from '../../lib/dates.ts'
import { formatMinutes, plural } from '../../lib/format.ts'
import { RollingNumber } from '../../ui/RollingNumber.tsx'
import styles from './Stats.module.css'

interface StatsProps {
  activity: Activity
  tasks: Task[]
  /** Minutes per day across all tracks, or null when nothing is tracked. */
  dailyTarget: number | null
  today: ISODate
}

export function Stats({ activity, tasks, dailyTarget, today }: StatsProps) {
  const done = tasks.filter((task) => task.done).length
  const week = totalOver(activity, today, 7)
  const days = streak(activity, today)
  const todays = activity.get(today)

  return (
    <dl className={styles.stats}>
      <div className={styles.tile}>
        <dt>Tasks done</dt>
        <dd className={styles.value}>
          <RollingNumber value={done} />
          <span className={styles.unit}>/ {tasks.length}</span>
        </dd>
        <dd className={styles.note}>
          {tasks.length
            ? `${Math.round((done / tasks.length) * 100)}% of everything`
            : 'Nothing yet'}
        </dd>
      </div>
      <div className={styles.tile}>
        <dt>This week</dt>
        <dd className={styles.value}>
          <RollingNumber value={week.tasks} />
          <span className={styles.unit}>{week.tasks === 1 ? 'task' : 'tasks'}</span>
        </dd>
        <dd className={styles.note}>
          {week.minutes > 0 ? `${formatMinutes(week.minutes)} logged` : 'In the last 7 days'}
        </dd>
      </div>
      <div className={styles.tile}>
        <dt>Streak</dt>
        <dd className={styles.value}>
          <RollingNumber value={days} />
          <span className={styles.unit}>{days === 1 ? 'day' : 'days'}</span>
        </dd>
        <dd className={styles.note}>
          {days > 0 ? 'Active days in a row' : 'Tick a task off to start one'}
        </dd>
      </div>
      <div className={styles.tile}>
        <dt>Today</dt>
        {dailyTarget ? (
          <>
            <dd className={styles.value}>
              <RollingNumber value={todays?.minutes ?? 0} />
              <span className={styles.unit}>min</span>
            </dd>
            <dd className={styles.note}>of a {dailyTarget}-minute target</dd>
          </>
        ) : (
          <>
            <dd className={styles.value}>
              <RollingNumber value={todays?.tasks ?? 0} />
              <span className={styles.unit}>{todays?.tasks === 1 ? 'task' : 'tasks'}</span>
            </dd>
            <dd className={styles.note}>{plural(tasks.length - done, 'task')} still open</dd>
          </>
        )}
      </div>
    </dl>
  )
}
