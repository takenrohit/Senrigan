import { FileSpreadsheet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useApp } from '../../data/store.ts'
import type { Source } from '../../data/types.ts'
import { formatDateTime, joinList, plural } from '../../lib/format.ts'
import { Button } from '../../ui/Button.tsx'
import styles from './SourceList.module.css'

function counts(source: Source): string {
  const total = (key: 'goals' | 'tasks' | 'tracks') =>
    source.sheets.reduce((sum, sheet) => sum + sheet[key], 0)
  const parts = [
    plural(total('goals'), 'goal'),
    plural(total('tasks'), 'task'),
    total('tracks') > 0 && plural(total('tracks'), 'time track'),
  ]
  return joinList(parts.filter((part): part is string => Boolean(part)))
}

export function SourceList() {
  const sources = useApp((state) => state.sources)
  const sorted = useMemo(
    () => Object.values(sources).toSorted((a, b) => b.importedAt.localeCompare(a.importedAt)),
    [sources],
  )

  if (sorted.length === 0) return null

  return (
    <section className={styles.section} aria-labelledby="sources-title">
      <h2 id="sources-title" className={styles.title}>
        Imported files
      </h2>
      <ul className={styles.list}>
        {sorted.map((source) => (
          <SourceRow key={source.id} source={source} />
        ))}
      </ul>
    </section>
  )
}

function SourceRow({ source }: { source: Source }) {
  const removeSource = useApp((state) => state.removeSource)
  const notify = useApp((state) => state.notify)
  const [confirming, setConfirming] = useState(false)
  const [removing, setRemoving] = useState(false)

  async function remove() {
    setRemoving(true)
    try {
      await removeSource(source.id)
      notify({ message: `Removed ${source.fileName}.` })
    } catch {
      notify({ message: `Couldn't remove ${source.fileName}.`, tone: 'error' })
      setRemoving(false)
    }
  }

  return (
    <li className={styles.row}>
      <FileSpreadsheet className={styles.icon} size={18} strokeWidth={1.5} aria-hidden="true" />
      <div className={styles.text}>
        <span className={styles.name}>{source.fileName}</span>
        <span className={styles.meta}>
          {confirming
            ? 'Removes everything this file brought in. Tasks you added yourself stay.'
            : `${formatDateTime(source.importedAt)} · ${counts(source)}`}
        </span>
      </div>
      {confirming ? (
        <div className={styles.actions}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setConfirming(false)}
            disabled={removing}
          >
            Keep
          </Button>
          <Button size="sm" variant="danger" onClick={() => void remove()} disabled={removing}>
            Remove
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
          Remove
        </Button>
      )}
    </li>
  )
}
