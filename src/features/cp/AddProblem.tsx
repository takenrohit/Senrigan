import { Plus } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useCp } from '../../data/cp/cpStore.ts'
import { parseProblemLink } from '../../data/cp/problems.ts'
import styles from './AddProblem.module.css'

interface AddProblemProps {
  listId: string
  /** Used in the input's accessible name. */
  listTitle: string
}

/**
 * "Add a problem" that turns into an input. Pasting a problem link adds it straight away;
 * typing one adds it on Enter. The input stays open for the next one.
 */
export function AddProblem({ listId, listTitle }: AddProblemProps) {
  const addProblem = useCp((state) => state.addProblem)
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const errorId = useId()

  useEffect(() => {
    if (editing) input.current?.focus()
  }, [editing])

  function close() {
    setEditing(false)
    setValue('')
    setError(null)
  }

  async function add(link: string) {
    if (busy) return
    setBusy(true)
    const failure = await addProblem(listId, link)
    setBusy(false)
    setError(failure)
    if (!failure) setValue('')
  }

  if (!editing) {
    return (
      <button type="button" className={styles.trigger} onClick={() => setEditing(true)}>
        <Plus size={14} aria-hidden="true" />
        Add a problem
      </button>
    )
  }

  return (
    <div>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          void add(value)
        }}
      >
        <Plus className={styles.icon} size={14} aria-hidden="true" />
        <input
          ref={input}
          className={styles.input}
          value={value}
          placeholder="Paste a LeetCode, Codeforces or CodeChef problem link"
          aria-label={`Problem link for ${listTitle}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setValue(event.target.value)
            setError(null)
          }}
          onPaste={(event) => {
            const pasted = event.clipboardData.getData('text')
            // Only a whole link pasted into an empty field is taken as "add this".
            if (value.trim() || !parseProblemLink(pasted)) return
            event.preventDefault()
            setValue(pasted.trim())
            void add(pasted)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') close()
          }}
          onBlur={() => {
            if (!value.trim()) close()
          }}
        />
      </form>
      {error && (
        <p id={errorId} className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
