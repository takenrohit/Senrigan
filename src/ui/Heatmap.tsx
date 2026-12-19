import {
  memo,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import type { Level } from '../data/activity.ts'
import { addDays, daysBetween, weekdayIndex, type ISODate } from '../lib/dates.ts'
import { formatDay, formatMonth } from '../lib/format.ts'
import { useElementWidth } from '../lib/useElementWidth.ts'
import styles from './Heatmap.module.css'

const LABEL_WIDTH = 28
const GAP = 3
const MIN_CELL = 10
const MAX_CELL = 15
const MAX_WEEKS = 53
const MIN_WEEKS = 8
const MONTH_ROW = 18
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

interface HeatmapProps {
  /** The last day shown, usually today. */
  end: ISODate
  value(date: ISODate): number
  level(value: number): Level
  /** What a day's value means, e.g. "3 tasks done". */
  describe(value: number): string
  /** Accessible name for the grid. */
  label: string
}

interface Day {
  date: ISODate
  amount: number
  level: Level
  future: boolean
}

function layout(width: number) {
  const space = width - LABEL_WIDTH + GAP
  const weeks = Math.max(MIN_WEEKS, Math.min(MAX_WEEKS, Math.floor(space / (MIN_CELL + GAP))))
  const cell = Math.max(MIN_CELL, Math.min(MAX_CELL, Math.floor(space / weeks - GAP)))
  return { weeks, cell, step: cell + GAP }
}

/**
 * A GitHub-style grid of days: one column per week, Monday at the top. It shows
 * as many weeks as fit, so it fills its container at any width. Each day is a
 * gridcell; the arrow keys move between days and Home and End jump to the ends.
 */
export function Heatmap({ end, value, level, describe, label }: HeatmapProps) {
  const [measure, width] = useElementWidth<HTMLDivElement>()
  const grid = useRef<HTMLTableElement>(null)
  const [pointed, setPointed] = useState<ISODate | null>(null)
  const [focused, setFocused] = useState<ISODate | null>(null)
  const [roving, setRoving] = useState<ISODate>(end)

  const { weeks, cell, step } = layout(width || 720)
  const start = addDays(end, -weekdayIndex(end) - (weeks - 1) * 7)

  const days = useMemo(
    () =>
      Array.from({ length: weeks * 7 }, (_, i): Day => {
        const date = addDays(start, i)
        const future = date > end
        const amount = future ? 0 : value(date)
        return { date, amount, level: level(amount), future }
      }),
    [start, end, weeks, value, level],
  )

  const months = useMemo(() => {
    const labels: { column: number; text: string }[] = []
    for (let column = 0; column < weeks; column++) {
      const first = addDays(start, column * 7)
      const monthStart = Array.from({ length: 7 }, (_, d) => addDays(first, d)).find((date) =>
        date.endsWith('-01'),
      )
      if (monthStart) labels.push({ column, text: formatMonth(monthStart) })
    }
    // The month the grid opens on gets a label too when there's room before the next one.
    if ((labels[0]?.column ?? weeks) >= 3) labels.unshift({ column: 0, text: formatMonth(start) })
    return labels
  }, [start, weeks])

  const clamp = (date: ISODate) => (date < start ? start : date > end ? end : date)
  const current = clamp(roving)

  function dateOf(target: EventTarget): ISODate | undefined {
    return (target as HTMLElement).closest<HTMLElement>('[data-date]')?.dataset.date
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = {
      ArrowLeft: -7,
      ArrowRight: 7,
      ArrowUp: -1,
      ArrowDown: 1,
    }
    const from = dateOf(event.target) ?? current
    let next: ISODate | null = null
    if (event.key in moves) next = clamp(addDays(from, moves[event.key] ?? 0))
    else if (event.key === 'Home') next = start
    else if (event.key === 'End') next = end
    if (!next) return
    event.preventDefault()
    setRoving(next)
    grid.current?.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus()
  }

  const shown = days.find((day) => day.date === (pointed ?? focused))
  const index = shown ? daysBetween(start, shown.date) : 0
  const gridWidth = weeks * step - GAP
  const tooltipX = Math.min(
    Math.max(LABEL_WIDTH + Math.floor(index / 7) * step + cell / 2, 70),
    LABEL_WIDTH + gridWidth - 70,
  )

  return (
    <div
      ref={measure}
      className={styles.heatmap}
      style={{ '--cell': `${cell}px`, '--gap': `${GAP}px`, '--weeks': weeks } as CSSProperties}
    >
      <div className={styles.months} aria-hidden="true">
        {months.map((month) => (
          <span
            key={`${month.column}${month.text}`}
            style={{ left: LABEL_WIDTH + month.column * step }}
          >
            {month.text}
          </span>
        ))}
      </div>
      <div className={styles.body}>
        <div className={styles.weekdays} aria-hidden="true">
          {WEEKDAYS.map((day, i) => (
            <span key={day}>{i % 2 === 0 && i < 5 ? day : ''}</span>
          ))}
        </div>
        <table
          ref={grid}
          className={styles.grid}
          role="grid"
          tabIndex={-1}
          aria-label={label}
          aria-readonly="true"
          onKeyDown={onKeyDown}
          onPointerOver={(event: PointerEvent<HTMLTableElement>) => {
            const date = dateOf(event.target)
            if (date && date <= end) setPointed(date)
          }}
          onPointerLeave={() => setPointed(null)}
          onFocus={(event: FocusEvent<HTMLTableElement>) => {
            const date = dateOf(event.target)
            if (!date) return
            setFocused(date)
            setRoving(date)
          }}
          onBlur={() => setFocused(null)}
        >
          <Cells days={days} weeks={weeks} end={end} current={current} describe={describe} />
        </table>
      </div>
      {shown && (
        <div
          className={styles.tooltip}
          style={{ left: tooltipX, top: MONTH_ROW + (index % 7) * step - 6 }}
          aria-hidden="true"
        >
          <strong>{describe(shown.amount)}</strong>
          <span>{formatDay(shown.date)}</span>
        </div>
      )}
    </div>
  )
}

interface CellsProps {
  days: Day[]
  weeks: number
  end: ISODate
  /** The one cell in the tab order. */
  current: ISODate
  describe(value: number): string
}

/** One table row per weekday. Rows use `display: contents`, so the cells form the CSS grid. */
const Cells = memo(function Cells({ days, weeks, end, current, describe }: CellsProps) {
  return (
    <tbody className={styles.rows}>
      {WEEKDAYS.map((weekday, row) => (
        <tr key={weekday} className={styles.row}>
          {Array.from({ length: weeks }, (_, column) => {
            const day = days[column * 7 + row]
            if (!day) return null
            return (
              <td
                key={day.date}
                className={styles.cell}
                data-date={day.date}
                data-level={day.level}
                data-future={day.future || undefined}
                data-today={day.date === end || undefined}
                tabIndex={day.date === current ? 0 : -1}
                aria-label={
                  day.future ? undefined : `${describe(day.amount)}, ${formatDay(day.date)}`
                }
                aria-hidden={day.future || undefined}
              />
            )
          })}
        </tr>
      ))}
    </tbody>
  )
})
