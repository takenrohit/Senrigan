import { ExternalLink } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { useCp } from '../../data/cp/cpStore.ts'
import { platformNames, platforms, profileUrl, type Platform } from '../../data/cp/problems.ts'
import { formatAgo } from '../../lib/format.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import styles from './HandlesCard.module.css'

export function HandlesCard() {
  return (
    <Card title="Your handles">
      <div className={styles.handles}>
        {platforms.map((platform) => (
          <HandleField key={platform} platform={platform} />
        ))}
      </div>
      <p className={styles.hint}>
        Every three hours Senrigan reads your public LeetCode and Codeforces profiles and ticks off
        what you’ve solved. It never asks for a password. LeetCode only shows your 20 most recent
        solves, so tick older ones by hand, and CodeChef problems too.
      </p>
    </Card>
  )
}

function HandleField({ platform }: { platform: Platform }) {
  const saved = useCp((state) => state.handles[platform])
  const saveHandle = useCp((state) => state.saveHandle)
  const removeHandle = useCp((state) => state.removeHandle)
  const [value, setValue] = useState(saved?.handle ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const id = useId()
  const name = platformNames[platform]
  const removing = saved !== undefined && value.trim() === ''
  const changed = value.trim() !== (saved?.handle ?? '')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!changed) return
    setBusy(true)
    setError(null)
    const failure = removing ? await removeHandle(platform) : await saveHandle(platform, value)
    setError(failure)
    if (!failure && !removing) setValue(value.trim())
    setBusy(false)
  }

  return (
    <form className={styles.field} onSubmit={(event) => void submit(event)}>
      <label htmlFor={id}>{name}</label>
      <div className={styles.row}>
        <input
          id={id}
          className={styles.input}
          value={value}
          placeholder="username"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => setValue(event.target.value)}
        />
        {changed ? (
          <Button type="submit" size="sm" disabled={busy}>
            {removing ? 'Remove' : 'Save'}
          </Button>
        ) : (
          saved && (
            <a
              className={styles.profile}
              href={profileUrl(platform, saved.handle)}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${saved.handle} on ${name}`}
            >
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          )
        )}
      </div>
      {error ? (
        <p id={`${id}-error`} className={styles.error} role="alert">
          {error}
        </p>
      ) : (
        saved && !changed && <SyncLine platform={platform} handle={saved.handle} />
      )}
    </form>
  )
}

/** When the sync job last read this handle, or why it couldn't. */
function SyncLine({ platform, handle }: { platform: Platform; handle: string }) {
  const sync = useCp((state) => state.syncs[platform])
  // Re-renders the "ago" each minute.
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])

  if (platform === 'codechef') {
    return <p className={styles.status}>Tick CodeChef problems off by hand.</p>
  }
  // A handle changed since the last sync hasn't been read yet.
  const current = sync?.handle === handle ? sync : undefined
  if (current?.error) return <p className={styles.error}>{current.error}</p>
  if (current?.syncedAt) {
    return (
      <p className={styles.status}>
        Synced <time dateTime={current.syncedAt}>{formatAgo(current.syncedAt, now)}</time>
      </p>
    )
  }
  return <p className={styles.status}>Waiting for the first sync.</p>
}
