import { Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../../data/store.ts'
import type { Task } from '../../data/types.ts'
import styles from './QuickAdd.module.css'

interface QuickAddProps {
  goalId: string | null
  /** Used in the input's accessible name. */
  goalTitle: string
  onAdded(task: Task): void
}

/** "Add a task" that turns into an input. Enter adds and stays open for the next one. */
export function QuickAdd({ goalId, goalTitle, onAdded }: QuickAddProps) {
  const addTask = useApp((state) => state.addTask)
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing) input.current?.focus()
  }, [editing])

  function close() {
    setEditing(false)
    setValue('')
  }

  if (!editing) {
    return (
      <button type="button" className={styles.trigger} onClick={() => setEditing(true)}>
        <Plus size={14} aria-hidden="true" />
        Add a task
      </button>
    )
  }

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault()
        const task = addTask({ title: value, goalId })
        if (!task) return
        setValue('')
        onAdded(task)
      }}
    >
      <Plus className={styles.icon} size={14} aria-hidden="true" />
      <input
        ref={input}
        className={styles.input}
        value={value}
        placeholder="Name the task, then press Enter"
        aria-label={`New task in ${goalTitle}`}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close()
        }}
        onBlur={() => {
          if (!value.trim()) close()
        }}
      />
    </form>
  )
}
