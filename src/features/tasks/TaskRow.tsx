import {
  defaultAnimateLayoutChanges,
  useSortable,
  type AnimateLayoutChanges,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Trash2 } from 'lucide-react'
import { Fragment, memo, useState } from 'react'
import type { Task } from '../../data/types.ts'
import { formatDate } from '../../lib/format.ts'
import { Checkbox } from '../../ui/Checkbox.tsx'
import styles from './TaskRow.module.css'

/** Slide rows into place whenever the list changes, not only after a drag. */
const animateLayoutChanges: AnimateLayoutChanges = (args) =>
  defaultAnimateLayoutChanges({ ...args, wasDragging: true })

interface TaskRowProps {
  task: Task
  highlight: boolean
  /** Fading out before "Hide done" removes it. */
  leaving: boolean
  onToggle(task: Task): void
  onDelete(task: Task): void
}

export const TaskRow = memo(function TaskRow({
  task,
  highlight,
  leaving,
  onToggle,
  onDelete,
}: TaskRowProps) {
  const [open, setOpen] = useState(false)
  const sortable = useSortable({ id: task.id, animateLayoutChanges })
  const hasDetails = task.notes !== null || task.details.length > 0 || task.due !== null

  return (
    <li
      ref={sortable.setNodeRef}
      id={`task-${task.id}`}
      className={styles.row}
      style={{
        transform: CSS.Translate.toString(sortable.transform),
        transition: sortable.transition,
      }}
      data-done={task.done || undefined}
      data-dragging={sortable.isDragging || undefined}
      data-highlight={highlight || undefined}
      data-leaving={leaving || undefined}
    >
      <div className={styles.line}>
        <button
          ref={sortable.setActivatorNodeRef}
          type="button"
          className={styles.handle}
          {...sortable.attributes}
          {...sortable.listeners}
          aria-label={`Move “${task.title}”`}
        >
          <GripVertical size={14} aria-hidden="true" />
        </button>
        <Checkbox checked={task.done} onChange={() => onToggle(task)} label={task.title} />
        {hasDetails ? (
          <button
            type="button"
            className={styles.title}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {task.title}
          </button>
        ) : (
          <span className={styles.title}>{task.title}</span>
        )}
        {task.tags.length > 0 && (
          <span className={styles.tags}>
            {task.tags.map((tag) => (
              <span key={tag} className={styles.tag}>
                {tag}
              </span>
            ))}
          </span>
        )}
        <button
          type="button"
          className={styles.delete}
          aria-label={`Delete “${task.title}”`}
          onClick={() => onDelete(task)}
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </div>
      {hasDetails && open && (
        <dl className={styles.details}>
          {task.due && (
            <>
              <dt>Due</dt>
              <dd>{formatDate(task.due)}</dd>
            </>
          )}
          {task.notes && (
            <>
              <dt>Notes</dt>
              <dd className={styles.notes}>{task.notes}</dd>
            </>
          )}
          {task.details.map((detail) => (
            <Fragment key={detail.label}>
              <dt>{detail.label}</dt>
              <dd>{detail.value}</dd>
            </Fragment>
          ))}
        </dl>
      )}
    </li>
  )
})
