import { hrefFor } from '../../app/router.ts'
import { describeGoalState, goalState, type GoalWithTasks } from '../../data/goals.ts'
import { progressOf } from '../../data/selectors.ts'
import type { ISODate } from '../../lib/dates.ts'
import { Card } from '../../ui/Card.tsx'
import { ProgressRing } from '../../ui/ProgressRing.tsx'
import { RollingNumber } from '../../ui/RollingNumber.tsx'
import styles from './GoalList.module.css'

const SHOWN = 6

interface GoalListProps {
  groups: GoalWithTasks[]
  /** Left out of the list because it has its own card. */
  current: GoalWithTasks | null
  today: ISODate
}

/** The goals after the current one, in roadmap order, each with a small ring. */
export function GoalList({ groups, current, today }: GoalListProps) {
  const rest = groups.filter((group) => group !== current)
  const open = rest.filter((group) => group.tasks.some((task) => !task.done))
  const shown = (open.length > 0 ? open : rest).slice(0, SHOWN)

  return (
    <Card
      title="Goals"
      actions={
        <a className={styles.all} href={hrefFor('goals')}>
          View all {groups.length}
        </a>
      }
    >
      <ul className={styles.list}>
        {shown.map(({ goal, tasks }) => {
          const progress = progressOf(tasks)
          return (
            <li key={goal.id} className={styles.item}>
              <ProgressRing
                value={progress.ratio}
                size={28}
                stroke={2.5}
                label={`${Math.round(progress.ratio * 100)}% done`}
              />
              <div className={styles.text}>
                <a className={styles.title} href={hrefFor('tasks', { goal: goal.id })}>
                  {goal.code && <span className={styles.code}>{goal.code}</span>}
                  {goal.title}
                </a>
                <span className={styles.meta}>
                  {goal.window ? `${goal.window.label} · ` : ''}
                  {describeGoalState(goalState(goal, progress, today))}
                </span>
              </div>
              <span className={styles.count}>
                <RollingNumber value={progress.done} />/{progress.total}
              </span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
