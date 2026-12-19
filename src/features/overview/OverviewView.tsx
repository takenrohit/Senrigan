import { useMemo, useState } from 'react'
import { hrefFor } from '../../app/router.ts'
import { buildActivity } from '../../data/activity.ts'
import { currentGoal } from '../../data/goals.ts'
import { groupTasks } from '../../data/selectors.ts'
import { useApp } from '../../data/store.ts'
import { formatLongDay } from '../../lib/format.ts'
import { useToday } from '../../lib/useToday.ts'
import { LinkButton } from '../../ui/Button.tsx'
import { Mark } from '../../ui/Mark.tsx'
import { Page } from '../../ui/Page.tsx'
import { ActivityCard } from './ActivityCard.tsx'
import { CurrentGoal } from './CurrentGoal.tsx'
import { GoalList } from './GoalList.tsx'
import styles from './OverviewView.module.css'
import { Stats } from './Stats.tsx'

export function OverviewView() {
  const status = useApp((state) => state.status)
  const goals = useApp((state) => state.goals)
  const tasks = useApp((state) => state.tasks)
  const sources = useApp((state) => state.sources)
  const tracks = useApp((state) => state.tracks)
  const timeEntries = useApp((state) => state.timeEntries)
  const today = useToday()

  const activity = useMemo(() => buildActivity(tasks, timeEntries), [tasks, timeEntries])
  const groups = useMemo(
    () =>
      groupTasks(goals, tasks, sources).flatMap(({ goal, tasks: list }) =>
        goal ? [{ goal, tasks: list }] : [],
      ),
    [goals, tasks, sources],
  )
  const taskList = useMemo(() => Object.values(tasks), [tasks])
  const dailyTarget = useMemo(() => {
    const targets = Object.values(tracks).map((track) => track.dailyTarget ?? 0)
    const total = targets.reduce((sum, target) => sum + target, 0)
    return targets.length > 0 ? total || null : null
  }, [tracks])

  // Keep the goal on screen until the page is left, so finishing it shows a full ring
  // instead of the card jumping to the next goal.
  const [pinned, setPinned] = useState<string | null>(null)
  const current = groups.find((group) => group.goal.id === pinned) ?? currentGoal(groups, today)
  if (current && current.goal.id !== pinned) setPinned(current.goal.id)

  if (status === 'loading') return <Page title="Overview" />

  if (taskList.length === 0 && groups.length === 0) {
    return (
      <Page title="Overview">
        <div className={styles.welcome}>
          <span className={styles.mark}>
            <Mark size={28} />
          </span>
          <h2 className={styles.welcomeTitle}>Start with a spreadsheet</h2>
          <p className={styles.welcomeText}>
            Senrigan reads every sheet in an Excel or CSV file and turns the rows into tasks, goals
            and time tracks you can tick off here. The file stays on this device.
          </p>
          <LinkButton variant="primary" href={hrefFor('import')}>
            Import a spreadsheet
          </LinkButton>
          <p className={styles.hint}>Or drop a file anywhere on this page.</p>
        </div>
      </Page>
    )
  }

  return (
    <Page title="Overview" description={formatLongDay(today)}>
      <Stats activity={activity} tasks={taskList} dailyTarget={dailyTarget} today={today} />
      <ActivityCard activity={activity} today={today} dailyTarget={dailyTarget} />
      <div className={styles.columns}>
        <CurrentGoal group={current} today={today} />
        <GoalList groups={groups} current={current} today={today} />
      </div>
    </Page>
  )
}
