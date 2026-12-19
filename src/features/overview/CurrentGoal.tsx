import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { hrefFor } from '../../app/router.ts'
import { describeGoalState, goalState, type GoalWithTasks } from '../../data/goals.ts'
import { progressOf } from '../../data/selectors.ts'
import { useApp } from '../../data/store.ts'
import type { ISODate } from '../../lib/dates.ts'
import { plural } from '../../lib/format.ts'
import { Card } from '../../ui/Card.tsx'
import { Checkbox } from '../../ui/Checkbox.tsx'
import { ProgressRing } from '../../ui/ProgressRing.tsx'
import { RollingNumber } from '../../ui/RollingNumber.tsx'
import styles from './CurrentGoal.module.css'

const NEXT = 4

interface CurrentGoalProps {
  group: GoalWithTasks | null
  today: ISODate
}

/** The goal in progress, with its next few tasks ready to tick off. */
export function CurrentGoal({ group, today }: CurrentGoalProps) {
  const toggleTask = useApp((state) => state.toggleTask)
  // Tasks ticked here stay listed, struck through, until the page is left.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set())

  if (!group) {
    return (
      <Card title="Now">
        <p className={styles.empty}>
          Every task is done. Import more work, or add tasks to a goal.
        </p>
      </Card>
    )
  }

  const { goal, tasks } = group
  const progress = progressOf(tasks)
  const percent = Math.round(progress.ratio * 100)
  const next = tasks.filter((task) => !task.done || ticked.has(task.id)).slice(0, NEXT)

  return (
    <Card title="Now" className={styles.card}>
      <div className={styles.goal}>
        <ProgressRing value={progress.ratio} size={60} stroke={3} label={`${percent}% done`}>
          <span className={styles.percent}>
            <RollingNumber value={percent} />
            <span className={styles.sign}>%</span>
          </span>
        </ProgressRing>
        <div className={styles.heading}>
          {goal.code && <span className={styles.code}>{goal.code}</span>}
          <h3 className={styles.title}>
            <a href={hrefFor('tasks', { goal: goal.id })}>{goal.title}</a>
          </h3>
          <p className={styles.when}>
            {goal.window && <span>{goal.window.label}</span>}
            <span className={styles.state}>
              {describeGoalState(goalState(goal, progress, today))}
            </span>
          </p>
        </div>
      </div>

      {goal.outcome && (
        <p className={styles.outcome}>
          <span>Done when</span> {goal.outcome}
        </p>
      )}

      {next.length === 0 && <p className={styles.empty}>All done here.</p>}
      <ul className={styles.next} aria-label="Next tasks">
        {next.map((task) => (
          <li key={task.id} data-done={task.done || undefined}>
            <Checkbox
              checked={task.done}
              label={task.title}
              onChange={() => {
                setTicked((current) => new Set(current).add(task.id))
                toggleTask(task.id)
              }}
            />
            <span className={styles.task}>{task.title}</span>
          </li>
        ))}
      </ul>

      <a className={styles.more} href={hrefFor('tasks', { goal: goal.id })}>
        All {plural(progress.total, 'task')} in {goal.code ?? goal.title}
        <ArrowRight size={14} aria-hidden="true" />
      </a>
    </Card>
  )
}
