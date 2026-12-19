import { useCallback, useEffect, useMemo, useState } from 'react'
import { hrefFor, useLocation } from '../../app/router.ts'
import { groupTasks } from '../../data/selectors.ts'
import { useApp } from '../../data/store.ts'
import { plural } from '../../lib/format.ts'
import { prefersReducedMotion } from '../../lib/motion.ts'
import { Button } from '../../ui/Button.tsx'
import { Page } from '../../ui/Page.tsx'
import { RollingNumber } from '../../ui/RollingNumber.tsx'
import { TaskGroup } from './TaskGroup.tsx'
import styles from './TasksView.module.css'

const NO_GOAL = 'none'

export function TasksView() {
  const goals = useApp((state) => state.goals)
  const tasks = useApp((state) => state.tasks)
  const sources = useApp((state) => state.sources)
  const groups = useMemo(() => groupTasks(goals, tasks, sources), [goals, tasks, sources])
  const [hideDone, setHideDone] = useState(false)
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())
  const { params } = useLocation()

  const total = Object.keys(tasks).length
  const done = Object.values(tasks).filter((task) => task.done).length

  const onCollapse = useCallback((goalId: string | null) => {
    const key = goalId ?? NO_GOAL
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  // `#/tasks?task=…` or `#/tasks?goal=…` opens that goal, scrolls to the target and flashes it.
  const target = params.get('task') ?? params.get('goal')
  const targetGoal = params.get('goal') ?? tasks[params.get('task') ?? '']?.goalId ?? null
  const [seenTarget, setSeenTarget] = useState<string | null>(null)
  if (target !== seenTarget) {
    setSeenTarget(target)
    if (targetGoal && collapsed.has(targetGoal)) {
      const next = new Set(collapsed)
      next.delete(targetGoal)
      setCollapsed(next)
    }
  }

  useEffect(() => {
    if (!target) return
    const frame = requestAnimationFrame(() => {
      const task = document.getElementById(`task-${target}`)
      const element = task ?? document.getElementById(`goal-${target}`)
      element?.scrollIntoView({
        // A goal opens at the top so its tasks are in view below it.
        block: task ? 'center' : 'start',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [target])

  const shown = groups.length > 0 ? groups : [{ goal: null, tasks: [], done: 0 }]

  return (
    <Page
      title="Tasks"
      description={
        total > 0 && (
          <>
            <RollingNumber value={done} /> of {plural(total, 'task')} done
          </>
        )
      }
      actions={
        total > 0 && (
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={hideDone}
            onClick={() => setHideDone((value) => !value)}
          >
            Hide done
          </Button>
        )
      }
    >
      {total === 0 && (
        <p className={styles.empty}>
          No tasks yet. <a href={hrefFor('import')}>Import a spreadsheet</a> and Senrigan will find
          them, or add one below.
        </p>
      )}
      <div className={styles.groups}>
        {shown.map((group) => {
          const key = group.goal?.id ?? NO_GOAL
          return (
            <TaskGroup
              key={key}
              group={group}
              hideDone={hideDone}
              collapsed={collapsed.has(key)}
              onCollapse={onCollapse}
              highlight={target}
            />
          )
        })}
      </div>
    </Page>
  )
}
