/** The smallest 1, 2, 2.5 or 5 × 10ⁿ at or above `value`, for a tidy axis maximum. */
export function niceCeiling(value: number): number {
  if (value <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 2.5, 5, 10].find((multiple) => multiple * magnitude >= value) ?? 10
  return step * magnitude
}

const MINUTE_STEPS = [30, 60, 120, 180, 240, 360, 480, 600, 720, 960, 1200, 1440]

/** An axis maximum in whole hours (or half an hour), so its halves read well too. */
export function niceMinutes(value: number): number {
  return MINUTE_STEPS.find((step) => step >= value) ?? Math.ceil(value / 240) * 240
}

/** "0", "30m", "2h", "1.5h": short enough for an axis. */
export function formatAxisMinutes(minutes: number): string {
  if (minutes === 0) return '0'
  if (minutes < 60) return `${minutes}m`
  return `${Number((minutes / 60).toFixed(1))}h`
}

/** `count` indexes spread evenly from 0 to `length - 1`, without repeats. */
export function spreadIndexes(length: number, count: number): number[] {
  if (length <= 0) return []
  if (length <= count) return Array.from({ length }, (_, i) => i)
  const indexes = Array.from({ length: count }, (_, k) =>
    Math.round((k * (length - 1)) / (count - 1)),
  )
  return [...new Set(indexes)]
}
