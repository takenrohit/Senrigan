import { memo } from 'react'
import { hrefFor } from '../../app/router.ts'
import { describeGoalState, goalState } from '../../data/goals.ts'
import { progressOf } from '../../data/selectors.ts'
import type { Goal, Task } from '../../data/types.ts'
import type { ISODate } from '../../lib/dates.ts'
import { plural } from '../../lib/format.ts'
import { ProgressRing } from '../../ui/ProgressRing.tsx'
import { RollingNumber } from '../../ui/RollingNumber.tsx'
import styles from './GoalCard.module.css'

interface GoalCardProps {
  goal: Goal
  tasks: Task[]
  today: ISODate
}

export const GoalCard = memo(function GoalCard({ goal, tasks, today }: GoalCardProps) {
  const progress = progressOf(tasks)
  const state = goalState(goal, progress, today)
  const percent = Math.round(progress.ratio * 100)

  return (
    <li className={styles.card} data-state={state.kind}>
      <div className={styles.top}>
        <ProgressRing value={progress.ratio} size={44} label={`${percent}% done`}>
          <span className={styles.percent}>
            <RollingNumber value={percent} />
            <span className={styles.sign}>%</span>
          </span>
        </ProgressRing>
        <div className={styles.heading}>
          {goal.code && <span className={styles.code}>{goal.code}</span>}
          <h2 className={styles.title}>
            <a className={styles.link} href={hrefFor('tasks', { goal: goal.id })}>
              {goal.title}
            </a>
          </h2>
          <p className={styles.when}>
            {goal.window && <span>{goal.window.label}</span>}
            <span className={styles.state}>{describeGoalState(state)}</span>
          </p>
        </div>
      </div>

      {(goal.outcome || goal.details.length > 0) && (
        <dl className={styles.facts}>
          {goal.outcome && (
            <div>
              <dt>Done when</dt>
              <dd>{goal.outcome}</dd>
            </div>
          )}
          {goal.details.map((detail) => (
            <div key={detail.label}>
              <dt>{detail.label}</dt>
              <dd>{detail.value}</dd>
            </div>
          ))}
        </dl>
      )}

      <p className={styles.footer}>
        <RollingNumber value={progress.done} /> of {plural(progress.total, 'task')}
      </p>
    </li>
  )
})
