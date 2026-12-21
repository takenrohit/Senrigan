import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { MAX_LIST_TITLE, useCp } from '../../data/cp/cpStore.ts'
import { Button } from '../../ui/Button.tsx'
import styles from './NewList.module.css'

interface NewListProps {
  /** With no lists yet, the form explains what lists are for and can't be cancelled. */
  first: boolean
  onDone(): void
}

export function NewList({ first, onDone }: NewListProps) {
  const createList = useCp((state) => state.createList)
  const [title, setTitle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const id = useId()
  const input = useRef<HTMLInputElement>(null)

  // Opened from "New list", so the field takes the focus. The first-list form is there on load.
  useEffect(() => {
    if (!first) input.current?.focus()
  }, [first])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const failure = await createList(title)
    setBusy(false)
    setError(failure)
    if (!failure) {
      setTitle('')
      onDone()
    }
  }

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)}>
      {first && (
        <p className={styles.intro}>
          Make a list for each topic or sheet you’re working through, then paste problem links into
          it. Or import a spreadsheet of problem links, or drop one on this page.
        </p>
      )}
      <label htmlFor={id} className={styles.label}>
        {first ? 'Name your first list' : 'New list'}
      </label>
      <div className={styles.row}>
        <input
          id={id}
          className={styles.input}
          value={title}
          maxLength={MAX_LIST_TITLE}
          placeholder="Graphs, Dynamic programming, Contest upsolves…"
          ref={input}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !first) onDone()
          }}
        />
        <Button type="submit" variant="primary" disabled={busy}>
          Create list
        </Button>
        {!first && (
          <Button variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
