import {
  defaultAnimateLayoutChanges,
  useSortable,
  type AnimateLayoutChanges,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Trash2 } from 'lucide-react'
import { memo, useRef, useState } from 'react'
import type { ListItem } from '../../data/cp/cpApi.ts'
import { difficultyOf, MAX_TOPIC, titleOf, topicOf, useCp } from '../../data/cp/cpStore.ts'
import { platformNames, problemKey, problemUrl, type Platform } from '../../data/cp/problems.ts'
import { Checkbox } from '../../ui/Checkbox.tsx'
import styles from './ProblemRow.module.css'

/** Slide rows into place whenever the list changes, not only after a drag. */
const animateLayoutChanges: AnimateLayoutChanges = (args) =>
  defaultAnimateLayoutChanges({ ...args, wasDragging: true })

const platformMarks: Record<Platform, string> = {
  leetcode: 'LC',
  codeforces: 'CF',
  codechef: 'CC',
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
        className={styles.delete}
        aria-label={`Remove “${title}”`}
        onClick={() => deleteItem(item.id)}
      >
        <Trash2 size={14} aria-hidden="true" />
      </button>
    </li>
  )
})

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
