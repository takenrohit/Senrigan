import { useMemo, type CSSProperties } from 'react'
import styles from './RollingNumber.module.css'

const formatters = new Map<string, Intl.NumberFormat>()

function formatter(options: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const key = JSON.stringify(options)
  let cached = formatters.get(key)
  if (!cached) {
    cached = new Intl.NumberFormat(undefined, options)
    formatters.set(key, cached)
  }
  return cached
}

interface RollingNumberProps {
  value: number
  format?: Intl.NumberFormatOptions
  className?: string
}

/**
 * Each digit is a vertical strip of 0–9 that slides to its new value, like an
 * odometer. Columns are keyed from the right, so the ones digit stays the ones
 * digit when the number grows. The strip is CSS generated content, so the
 * element's text is just the number: it reads, copies and tests as "125".
 */
export function RollingNumber({ value, format, className }: RollingNumberProps) {
  const text = formatter(format).format(value)
  const chars = useMemo(() => [...text], [text])

  return (
    <span className={className ? `${styles.number} ${className}` : styles.number}>
      <span className="sr-only">{text}</span>
      <span className={styles.chars} aria-hidden="true">
        {chars.map((char, i) => {
          const place = chars.length - i
          if (!/\d/.test(char)) {
            return <span key={`${place}${char}`} className={styles.symbol} data-char={char} />
          }
          return (
            <span key={place} className={styles.digit}>
              <span className={styles.strip} style={{ '--digit': Number(char) } as CSSProperties} />
            </span>
          )
        })}
      </span>
    </span>
  )
}
