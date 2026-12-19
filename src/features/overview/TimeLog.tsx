import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useApp } from '../../data/store.ts'
import type { DayNote, TimeEntry, Track } from '../../data/types.ts'
import { addDays, type ISODate } from '../../lib/dates.ts'
import { formatDay } from '../../lib/format.ts'
import { Card } from '../../ui/Card.tsx'
import { RollingNumber } from '../../ui/RollingNumber.tsx'
import styles from './TimeLog.module.css'

const STEP = 15

interface TimeLogProps {
  tracks: Track[]
  timeEntries: Record<string, TimeEntry>
  dayNotes: DayNote[]
  today: ISODate
}

function dayLabel(date: ISODate, today: ISODate): string {
  if (date === today) return 'Today'
  if (date === addDays(today, -1)) return 'Yesterday'
  return formatDay(date)
}

/** Minutes per track for one day, against each track's daily target. */
export function TimeLog({ tracks, timeEntries, dayNotes, today }: TimeLogProps) {
  const setMinutes = useApp((state) => state.setMinutes)
  const [date, setDate] = useState(today)

  const rows = tracks.map((track) => ({
    track,
    minutes: timeEntries[`${track.id}:${date}`]?.minutes ?? 0,
  }))
  const total = rows.reduce((sum, row) => sum + row.minutes, 0)
  const target = tracks.reduce((sum, track) => sum + (track.dailyTarget ?? 0), 0)
  const notes = dayNotes.filter((note) => note.date === date)

  return (
    <Card
      title="Time"
      actions={
        <div className={styles.day}>
          <button
            type="button"
            className={styles.dayButton}
            aria-label="Previous day"
            onClick={() => setDate(addDays(date, -1))}
          >
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
          <span className={styles.dayLabel} aria-live="polite">
            {dayLabel(date, today)}
          </span>
          <button
            type="button"
            className={styles.dayButton}
            aria-label="Next day"
            disabled={date >= today}
            onClick={() => setDate(addDays(date, 1))}
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>
      }
    >
      <p className={styles.total}>
        <RollingNumber value={total} />
        <span className={styles.of}>{target > 0 ? `/ ${target} min` : 'min'}</span>
      </p>

      {notes.length > 0 && (
        <ul className={styles.notes}>
          {notes.map((note) => (
            <li key={note.id}>
              <span>{note.label}</span> {note.value}
            </li>
          ))}
        </ul>
      )}

      <ul className={styles.tracks}>
        {rows.map(({ track, minutes }) => {
          const fill = track.dailyTarget ? Math.min(1, minutes / track.dailyTarget) : 0
          return (
            <li key={track.id} className={styles.track} data-met={fill >= 1 || undefined}>
              <div className={styles.trackHead}>
                <span className={styles.name}>{track.name}</span>
                <span className={styles.amount}>
                  <RollingNumber value={minutes} />
                  {track.dailyTarget ? ` / ${track.dailyTarget}` : ''} min
                </span>
              </div>
              <span
                className={styles.bar}
                style={{ '--fill': fill } as CSSProperties}
                aria-hidden="true"
              />
              <div className={styles.controls}>
                <button
                  type="button"
                  className={styles.step}
                  aria-label={`${STEP} fewer minutes of ${track.name}`}
                  disabled={minutes === 0}
                  onClick={() => setMinutes(track.id, date, minutes - STEP)}
                >
                  <Minus size={13} aria-hidden="true" />
                </button>
                <MinutesInput
                  key={`${track.id}:${date}:${minutes}`}
                  minutes={minutes}
                  label={`Minutes of ${track.name} on ${dayLabel(date, today)}`}
                  onCommit={(value) => setMinutes(track.id, date, value)}
                />
                <button
                  type="button"
                  className={styles.step}
                  aria-label={`${STEP} more minutes of ${track.name}`}
                  onClick={() => setMinutes(track.id, date, minutes + STEP)}
                >
                  <Plus size={13} aria-hidden="true" />
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

interface MinutesInputProps {
  minutes: number
  label: string
  onCommit(minutes: number): void
}

/** Commits on Enter or blur rather than on every keystroke. */
function MinutesInput({ minutes, label, onCommit }: MinutesInputProps) {
  const [draft, setDraft] = useState(String(minutes))

  function commit() {
    const value = Number(draft)
    if (Number.isFinite(value) && value >= 0) onCommit(value)
    else setDraft(String(minutes))
  }

  return (
    <input
      className={styles.input}
      type="number"
      inputMode="numeric"
      min={0}
      step={5}
      value={draft}
      aria-label={label}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit()
        if (event.key === 'Escape') setDraft(String(minutes))
      }}
    />
  )
}
