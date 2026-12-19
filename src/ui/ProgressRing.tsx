import type { CSSProperties, ReactNode } from 'react'
import styles from './ProgressRing.module.css'

interface ProgressRingProps {
  /** 0 to 1. */
  value: number
  size?: number
  stroke?: number
  /** Accessible description; defaults to the percentage. */
  label?: string
  /** Shown in the middle of the ring. */
  children?: ReactNode
}

/** A thin arc that sweeps to its value on first paint and whenever it changes. */
export function ProgressRing({
  value,
  size = 40,
  stroke = 2.5,
  label,
  children,
}: ProgressRingProps) {
  const ratio = Math.min(1, Math.max(0, value))
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const centre = size / 2
  const arc = {
    '--circumference': `${circumference}px`,
    '--offset': `${circumference * (1 - ratio)}px`,
  } as CSSProperties

  return (
    <span className={styles.ring} style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={label ?? `${Math.round(ratio * 100)}% done`}
      >
        <circle className={styles.track} cx={centre} cy={centre} r={radius} strokeWidth={stroke} />
        <circle
          className={styles.arc}
          cx={centre}
          cy={centre}
          r={radius}
          strokeWidth={stroke}
          strokeDasharray={circumference}
          style={arc}
          data-empty={ratio === 0 || undefined}
          data-full={ratio === 1 || undefined}
        />
      </svg>
      {children && (
        <span className={styles.label} aria-hidden="true">
          {children}
        </span>
      )}
    </span>
  )
}
