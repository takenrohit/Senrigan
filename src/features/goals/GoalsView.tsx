import { useMemo } from 'react'
import { hrefFor } from '../../app/router.ts'
import { groupTasks } from '../../data/selectors.ts'
import { useApp } from '../../data/store.ts'
import { plural } from '../../lib/format.ts'
import { useToday } from '../../lib/useToday.ts'
import { Page } from '../../ui/Page.tsx'
import { RollingNumber } from '../../ui/RollingNumber.tsx'
import { GoalCard } from './GoalCard.tsx'
import styles from './GoalsView.module.css'

export function GoalsView() {
  const goals = useApp((state) => state.goals)
  const tasks = useApp((state) => state.tasks)
  const sources = useApp((state) => state.sources)
  const today = useToday()

  const groups = useMemo(
    () =>
      groupTasks(goals, tasks, sources).flatMap(({ goal, tasks: list, done }) =>
        goal ? [{ goal, tasks: list, done }] : [],
      ),
    [goals, tasks, sources],
  )
  const finished = groups.filter(
    (group) => group.tasks.length > 0 && group.done === group.tasks.length,
  )

  return (
    <Page
      title="Goals"
      description={
        groups.length > 0 && (
          <>
            {plural(groups.length, 'goal')} · <RollingNumber value={finished.length} /> done
          </>
        )
      }
    >
      {groups.length === 0 ? (
        <p className={styles.empty}>
          No goals yet. <a href={hrefFor('import')}>Import a spreadsheet</a> with phases, milestones
          or any column that groups its rows, and they show up here.
        </p>
      ) : (
        <ul className={styles.grid}>
          {groups.map(({ goal, tasks: list }) => (
            <GoalCard key={goal.id} goal={goal} tasks={list} today={today} />
          ))}
        </ul>
      )}
    </Page>
  )
}
