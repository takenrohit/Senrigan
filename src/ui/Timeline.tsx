import { area, curveMonotoneX, line } from 'd3-shape'
import { useId, useMemo, useState, type PointerEvent, type ReactNode } from 'react'
import { daysBetween, type ISODate } from '../lib/dates.ts'
import { formatDay, formatLongDay } from '../lib/format.ts'
import { useElementWidth } from '../lib/useElementWidth.ts'
import { useTween } from '../lib/useTween.ts'
import { spreadIndexes } from './scale.ts'
import styles from './Timeline.module.css'

export interface TimelinePoint {
  date: ISODate
  value: number
}

export interface TimelineBand {
  start: ISODate
  end: ISODate
  label: string
}

export interface TimelineAxis {
  /** Rounds the largest value up to a tidy maximum. */
  max(value: number): number
  /** Short tick label: "4h", "2". */
  format(value: number): string
}

interface TimelineProps {
  /** One point per day, oldest first. */
  points: TimelinePoint[]
  label: string
  /** "95 min", "3 tasks", for the tooltip and screen readers. */
  formatValue(value: number): string
  axis: TimelineAxis
  /** Drawn as a dashed line, e.g. a daily target. */
  target?: number | null
  /** Shaded spans behind the line, e.g. goal windows. */
  bands?: TimelineBand[]
  /** Days to mark with a dot on the baseline. */
  markers?: ReadonlySet<ISODate>
  /** Extra lines for the tooltip of a day. */
  details?(point: TimelinePoint): ReactNode
}

const HEIGHT = 208
const MARGIN = { top: 26, right: 12, bottom: 26, left: 44 }

/**
 * A daily line chart. Hovering, or moving with the arrow keys once focused,
 * picks out a day and shows its exact value, its date and whatever context
 * `details` adds. To assistive tech it is a range input, so each step reads
 * out the day it lands on.
 */
export function Timeline({
  points,
  label,
  formatValue,
  axis,
  target = null,
  bands = [],
  markers,
  details,
}: TimelineProps) {
  const [measure, measured] = useElementWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const gradient = useId()

  const raw = useMemo(() => points.map((point) => point.value), [points])
  const values = useTween(raw)

  const width = Math.max(measured, 280)
  const innerWidth = width - MARGIN.left - MARGIN.right
  const innerHeight = HEIGHT - MARGIN.top - MARGIN.bottom
  const last = points.length - 1
  // Headroom above the busiest day, but a target can sit on the top line.
  const max = axis.max(Math.max(target ?? 0, Math.max(...raw, 0) * 1.1, 1))

  const x = (index: number) =>
    MARGIN.left + (last > 0 ? (index / last) * innerWidth : innerWidth / 2)
  const y = (value: number) => MARGIN.top + innerHeight - (Math.max(0, value) / max) * innerHeight
  const baseline = y(0)

  const linePath = line<number>()
    .x((_, i) => x(i))
    .y(y)
    .curve(curveMonotoneX)(values as number[])
  const areaPath = area<number>()
    .x((_, i) => x(i))
    .y0(baseline)
    .y1(y)
    .curve(curveMonotoneX)(values as number[])

  const first = points[0]?.date
  const indexOf = (date: ISODate) => (first ? daysBetween(first, date) : 0)
  const shownBands = bands.flatMap((band) => {
    if (!first || points.length === 0) return []
    const from = Math.max(0, indexOf(band.start))
    const to = Math.min(last, indexOf(band.end))
    return from <= to ? [{ ...band, x1: x(from), x2: x(to) }] : []
  })

  const point = active !== null ? points[active] : undefined
  const focusIndex = active ?? last
  const valueText = (index: number) => {
    const day = points[index]
    return day ? `${formatValue(day.value)} on ${formatDay(day.date)}` : ''
  }

  function pick(event: PointerEvent<SVGRectElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const ratio = (event.clientX - box.left) / box.width
    setActive(Math.min(last, Math.max(0, Math.round(ratio * last))))
  }

  // The tooltip sits beside the cursor line, on whichever side has more room.
  const cursorX = x(active ?? 0)
  const onLeft = cursorX > width / 2
  const pointY = point ? y(values[active ?? 0] ?? 0) : 0

  return (
    <div ref={measure} className={styles.timeline}>
      {/* The keyboard and screen readers scrub through days with a native range input. */}
      <input
        className={styles.scrubber}
        type="range"
        min={0}
        max={Math.max(0, last)}
        step={1}
        value={focusIndex}
        aria-label={label}
        aria-valuetext={valueText(focusIndex)}
        onChange={(event) => setActive(Number(event.target.value))}
        onFocus={() => setActive((current) => current ?? last)}
        onBlur={() => setActive(null)}
      />
      <svg width={width} height={HEIGHT} aria-hidden="true">
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {shownBands.map((band, i) => (
          <g key={`${band.label}${band.start}`}>
            <rect
              className={i % 2 === 0 ? styles.band : styles.bandAlt}
              x={band.x1}
              y={MARGIN.top - 18}
              width={Math.max(1, band.x2 - band.x1)}
              height={innerHeight + 18}
            />
            {band.x2 - band.x1 > 64 && (
              <text className={styles.bandLabel} x={band.x1 + 6} y={MARGIN.top - 6}>
                {band.label}
              </text>
            )}
          </g>
        ))}

        {[0, max / 2, max].map((tick) => (
          <g key={tick}>
            <line
              className={styles.grid}
              x1={MARGIN.left}
              x2={width - MARGIN.right}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text
              className={styles.axis}
              x={MARGIN.left - 8}
              y={y(tick)}
              textAnchor="end"
              dominantBaseline="middle"
            >
              {axis.format(tick)}
            </text>
          </g>
        ))}

        {spreadIndexes(points.length, width < 520 ? 3 : 5).map((index) => (
          <text
            key={index}
            className={styles.axis}
            x={x(index)}
            y={HEIGHT - 8}
            textAnchor={index === 0 ? 'start' : index === last ? 'end' : 'middle'}
          >
            {points[index] ? formatDay(points[index].date) : ''}
          </text>
        ))}

        {target !== null && target <= max && (
          <line
            className={styles.target}
            x1={MARGIN.left}
            x2={width - MARGIN.right}
            y1={y(target)}
            y2={y(target)}
          />
        )}

        <path className={styles.area} d={areaPath ?? ''} fill={`url(#${gradient})`} />
        <path className={styles.line} d={linePath ?? ''} />

        {markers &&
          points.map((day, i) =>
            markers.has(day.date) ? (
              <circle key={day.date} className={styles.marker} cx={x(i)} cy={baseline} r={2.5} />
            ) : null,
          )}

        {point && (
          <g className={styles.cursor}>
            <line x1={x(active ?? 0)} x2={x(active ?? 0)} y1={MARGIN.top} y2={baseline} />
            <circle cx={x(active ?? 0)} cy={pointY} r={4} />
          </g>
        )}

        <rect
          className={styles.hit}
          x={MARGIN.left}
          y={0}
          width={innerWidth}
          height={HEIGHT}
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={() => setActive(null)}
        />
      </svg>

      {point && (
        <div
          className={styles.tooltip}
          data-side={onLeft ? 'left' : 'right'}
          style={{ left: onLeft ? cursorX - 14 : cursorX + 14, top: MARGIN.top - 8 }}
          aria-hidden="true"
        >
          <span className={styles.date}>{formatLongDay(point.date)}</span>
          <strong className={styles.value}>{formatValue(point.value)}</strong>
          {details?.(point)}
        </div>
      )}
    </div>
  )
}
