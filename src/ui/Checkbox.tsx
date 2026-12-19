import styles from './Checkbox.module.css'

interface CheckboxProps {
  checked: boolean
  onChange(): void
  /** Accessible name, usually the task title. */
  label: string
}

/**
 * A native checkbox with a drawn tick. Everything animates with transitions
 * rather than keyframes, so boxes that start checked don't animate on load.
 */
export function Checkbox({ checked, onChange, label }: CheckboxProps) {
  return (
    <span className={styles.box} data-checked={checked || undefined}>
      <input
        type="checkbox"
        className={styles.input}
        checked={checked}
        onChange={onChange}
        aria-label={label}
      />
      <svg className={styles.tick} viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3.75 8.25 6.75 11.25 12.25 5" pathLength={1} />
      </svg>
    </span>
  )
}
