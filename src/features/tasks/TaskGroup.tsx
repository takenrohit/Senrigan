import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type Modifier,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { ChevronRight } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { GoalGroup } from '../../data/selectors.ts'
import { useApp } from '../../data/store.ts'
import type { Task } from '../../data/types.ts'
import { ProgressRing } from '../../ui/ProgressRing.tsx'
import { RollingNumber } from '../../ui/RollingNumber.tsx'
import { QuickAdd } from './QuickAdd.tsx'
import styles from './TaskGroup.module.css'
import { TaskRow } from './TaskRow.tsx'

/** With "Hide done" on, a ticked task stays long enough to see the tick, then fades. */
const LINGER_MS = 700
const LEAVE_MS = 240

/** Rows move up and down only, and stay inside their own list. */
const withinList: Modifier = ({ transform, draggingNodeRect, containerNodeRect }) => {
  if (!draggingNodeRect || !containerNodeRect) return { ...transform, x: 0 }
  const top = containerNodeRect.top - draggingNodeRect.top
  const bottom = containerNodeRect.bottom - draggingNodeRect.bottom
  return { ...transform, x: 0, y: Math.min(Math.max(transform.y, top), bottom) }
}

const screenReaderInstructions = {
  draggable:
    'To pick up a task, press space or enter. Use the arrow keys to move it, then space or enter to drop it, or escape to cancel.',
}

type Departure = 'lingering' | 'leaving'

function useDepartures() {
  const [departures, setDepartures] = useState(() => new Map<string, Departure>())
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach(clearTimeout)
  }, [])

  const depart = useCallback((id: string) => {
    const mark = (phase: Departure | null) =>
      setDepartures((current) => {
        const next = new Map(current)
        if (phase) next.set(id, phase)
        else next.delete(id)
        return next
      })
    const after = (ms: number, run: () => void) => {
      const timer = setTimeout(() => {
        timers.current.delete(timer)
        run()
      }, ms)
      timers.current.add(timer)
    }

    mark('lingering')
    after(LINGER_MS, () => mark('leaving'))
    after(LINGER_MS + LEAVE_MS, () => mark(null))
  }, [])

  return { departures, depart }
}

interface TaskGroupProps {
  group: GoalGroup
  hideDone: boolean
  collapsed: boolean
  onCollapse(goalId: string | null): void
  /** Task or goal id to flash once. */
  highlight: string | null
}

export const TaskGroup = memo(function TaskGroup({
  group,
  hideDone,
  collapsed,
  onCollapse,
  highlight,
}: TaskGroupProps) {
  const toggleTask = useApp((state) => state.toggleTask)
  const deleteTask = useApp((state) => state.deleteTask)
  const reorderTasks = useApp((state) => state.reorderTasks)
  const { departures, depart } = useDepartures()
  const [added, setAdded] = useState<string | null>(null)

  const { goal, tasks } = group
  const id = goal?.id ?? 'none'
  const title = goal?.title ?? 'No goal'
  const visible = hideDone ? tasks.filter((task) => !task.done || departures.has(task.id)) : tasks
  const ids = useMemo(() => visible.map((task) => task.id), [visible])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 3 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const announcements = useMemo<Announcements>(() => {
    const name = (taskId: UniqueIdentifier | undefined) =>
      tasks.find((task) => task.id === taskId)?.title ?? 'the task'
    return {
      onDragStart: ({ active }) => `Picked up ${name(active.id)}.`,
      onDragOver: ({ active, over }) =>
        over
          ? `${name(active.id)} is over ${name(over.id)}.`
          : `${name(active.id)} is not over a task.`,
      onDragEnd: ({ active, over }) =>
        over
          ? `${name(active.id)} moved to where ${name(over.id)} was.`
          : `${name(active.id)} was dropped.`,
      onDragCancel: ({ active }) => `Moving ${name(active.id)} was cancelled.`,
    }
  }, [tasks])

  const onToggle = useCallback(
    (task: Task) => {
      if (hideDone && !task.done) depart(task.id)
      toggleTask(task.id)
    },
    [hideDone, depart, toggleTask],
  )

  const onDelete = useCallback((task: Task) => deleteTask(task.id), [deleteTask])

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    // Move within the full list so tasks hidden by "Hide done" keep their places.
    const all = tasks.map((task) => task.id)
    reorderTasks(arrayMove(all, all.indexOf(String(active.id)), all.indexOf(String(over.id))))
  }

  return (
    <section
      id={`goal-${id}`}
      className={styles.group}
      data-highlight={highlight === id || undefined}
    >
      <h2 className={styles.heading}>
        <button
          type="button"
          className={styles.header}
          aria-expanded={!collapsed}
          aria-controls={`tasks-${id}`}
          onClick={() => onCollapse(goal?.id ?? null)}
        >
          <ChevronRight className={styles.chevron} size={14} aria-hidden="true" />
          {goal?.code && <span className={styles.code}>{goal.code}</span>}
          <span className={styles.title}>{title}</span>
          {goal?.window && <span className={styles.window}>{goal.window.label}</span>}
          <ProgressRing
            value={tasks.length ? group.done / tasks.length : 0}
            size={16}
            stroke={2}
            label={`${group.done} of ${tasks.length} done`}
          />
          <span className={styles.count} aria-hidden="true">
            <RollingNumber value={group.done} />/{tasks.length}
          </span>
        </button>
      </h2>

      <div className={styles.collapse} data-collapsed={collapsed || undefined} inert={collapsed}>
        <div id={`tasks-${id}`} className={styles.body}>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[withinList]}
            accessibility={{ announcements, screenReaderInstructions }}
            onDragEnd={onDragEnd}
          >
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              <ul className={styles.list} aria-label={`Tasks in ${title}`}>
                {visible.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    highlight={highlight === task.id || added === task.id}
                    leaving={departures.get(task.id) === 'leaving'}
                    onToggle={onToggle}
                    onDelete={onDelete}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
          <QuickAdd
            goalId={goal?.id ?? null}
            goalTitle={title}
            onAdded={(task) => setAdded(task.id)}
          />
        </div>
      </div>
    </section>
  )
})
