import {
  defaultAnimateLayoutChanges,
  useSortable,
  type AnimateLayoutChanges,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, NotebookPen, Trash2 } from 'lucide-react'
import { memo, useEffect, useId, useRef, useState } from 'react'
import type { ListItem } from '../../data/cp/cpApi.ts'
import {
  difficultyOf,
  MAX_REMARKS,
  MAX_TOPIC,
  titleOf,
  topicOf,
  useCp,
} from '../../data/cp/cpStore.ts'
import { platformNames, problemKey, problemUrl, type Platform } from '../../data/cp/problems.ts'
import { Checkbox } from '../../ui/Checkbox.tsx'
import styles from './ProblemRow.module.css'

/** Slide rows into place whenever the list changes, not only after a drag. */
const animateLayoutChanges: AnimateLayoutChanges = (args) =>
  defaultAnimateLayoutChanges({ ...args, wasDragging: true })

const platformMarks: Record<Platform, string> = {
  leetcode: 'LC',
  codeforces: 'CF',
}

export const ProblemRow = memo(function ProblemRow({ item }: { item: ListItem }) {
  const key = problemKey(item)
  const solved = useCp((state) => key in state.solves)
  const problem = useCp((state) => state.problems[key])
  const title = useCp((state) => titleOf(state, item))
  const difficulty = useCp((state) => difficultyOf(state, item))
  const toggleSolved = useCp((state) => state.toggleSolved)
  const deleteItem = useCp((state) => state.deleteItem)
  const sortable = useSortable({ id: item.id, animateLayoutChanges })
  const [open, setOpen] = useState(false)
  const remarksId = useId()
  const hasRemarks = item.remarks !== ''

  return (
    <li
      ref={sortable.setNodeRef}
      className={styles.row}
      style={{
        transform: CSS.Translate.toString(sortable.transform),
        transition: sortable.transition,
      }}
      data-solved={solved || undefined}
      data-dragging={sortable.isDragging || undefined}
    >
      <div className={styles.line}>
        <button
          ref={sortable.setActivatorNodeRef}
          type="button"
          className={styles.handle}
          {...sortable.attributes}
          {...sortable.listeners}
          aria-label={`Move “${title}”`}
        >
          <GripVertical size={14} aria-hidden="true" />
        </button>
        <Checkbox checked={solved} onChange={() => toggleSolved(item)} label={title} />
        <a className={styles.title} href={problemUrl(item)} target="_blank" rel="noreferrer">
          {title}
        </a>
        <span className={styles.meta}>
          {difficulty && (
            <span className={styles.difficulty} data-level={difficulty}>
              {difficulty}
            </span>
          )}
          {problem?.rating != null && <span className={styles.rating}>{problem.rating}</span>}
          <Topic item={item} title={title} />
          <abbr className={styles.platform} title={platformNames[item.platform]}>
            {platformMarks[item.platform]}
          </abbr>
        </span>
        <button
          type="button"
          className={styles.notes}
          data-has={hasRemarks || undefined}
          aria-expanded={open}
          aria-controls={open ? remarksId : undefined}
          aria-label={hasRemarks ? `Remarks on “${title}”` : `Add remarks to “${title}”`}
          onClick={() => setOpen((value) => !value)}
        >
          <NotebookPen size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.delete}
          aria-label={`Remove “${title}”`}
          onClick={() => deleteItem(item.id)}
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </div>
      {open ? (
        <Remarks item={item} title={title} id={remarksId} onClose={() => setOpen(false)} />
      ) : (
        hasRemarks && (
          // A mouse shortcut to the same editor as the notes button, which is the one to use by keyboard.
          <button
            type="button"
            className={styles.preview}
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => setOpen(true)}
          >
            {item.remarks.split('\n')[0]}
          </button>
        )
      )}
    </li>
  )
})

interface RemarksProps {
  item: ListItem
  title: string
  id: string
  onClose(): void
}

/** The problem's remarks, saved when the box loses focus. Escape closes it without saving. */
function Remarks({ item, title, id, onClose }: RemarksProps) {
  const setRemarks = useCp((state) => state.setRemarks)
  const [value, setValue] = useState(item.remarks)
  const field = useRef<HTMLTextAreaElement>(null)
  // Set by Escape, so the blur as the box closes doesn't save what was typed.
  const cancelled = useRef(false)

  useEffect(() => {
    const box = field.current
    if (!box) return
    box.focus()
    box.setSelectionRange(box.value.length, box.value.length)
  }, [])

  return (
    <div className={styles.remarks} id={id}>
      <textarea
        ref={field}
        className={styles.remarksInput}
        value={value}
        maxLength={MAX_REMARKS}
        rows={3}
        placeholder="The approach, a mistake to avoid, when to revisit…"
        aria-label={`Remarks on “${title}”`}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => {
          if (!cancelled.current) setRemarks(item.id, value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            cancelled.current = true
            onClose()
          }
        }}
      />
      <p className={styles.remarksHint}>Saved when you click away. Esc closes without saving.</p>
    </div>
  )
}

/** The item's topic as a chip; click to change it. Clearing it goes back to the problem's tag. */
function Topic({ item, title }: { item: ListItem; title: string }) {
  const topic = useCp((state) => topicOf(state, item))
  const setTopic = useCp((state) => state.setTopic)
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  // Set by Escape, so the blur as the field closes doesn't save what was typed.
  const cancelled = useRef(false)

  function finish(save: boolean) {
    if (!editing) return
    if (save && !cancelled.current) setTopic(item.id, value)
    cancelled.current = !save
    setEditing(false)
  }

  if (editing) {
    return (
      <form
        className={styles.topicForm}
        onSubmit={(event) => {
          event.preventDefault()
          finish(true)
        }}
      >
        <input
          className={styles.topicInput}
          value={value}
          maxLength={MAX_TOPIC}
          placeholder="Topic"
          aria-label={`Topic of “${title}”`}
          ref={(input) => input?.focus()}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') finish(false)
          }}
          onBlur={() => finish(true)}
        />
      </form>
    )
  }

  return (
    <button
      type="button"
      className={styles.topic}
      data-empty={topic === null || undefined}
      aria-label={topic ? `${topic}, topic of “${title}”` : `Add a topic to “${title}”`}
      onClick={() => {
        cancelled.current = false
        setValue(item.topic ?? '')
        setEditing(true)
      }}
    >
      {topic ?? 'Topic'}
    </button>
  )
}
