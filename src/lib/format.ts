import { parseISODate, type ISODate } from './dates.ts'

/** "1 task", "125 tasks". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : pluralForm}`
}

/** "a", "a and b", "a, b and c". */
export function joinList(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}

export function truncate(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text
}

/** "45 min", "2 h", "1 h 35 min". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = Math.round(minutes % 60)
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const weekdayDate = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})
const longDate = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})
const shortMonth = new Intl.DateTimeFormat(undefined, { month: 'short' })

/** "Thu, 17 Dec". */
export function formatDay(iso: ISODate): string {
  return weekdayDate.format(parseISODate(iso))
}

/** "Saturday, 19 December". */
export function formatLongDay(iso: ISODate): string {
  return longDate.format(parseISODate(iso))
}

/** "Dec". */
export function formatMonth(iso: ISODate): string {
  return shortMonth.format(parseISODate(iso))
}

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso))
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
const steps: [Intl.RelativeTimeFormatUnit, number][] = [
  ['minute', 60],
  ['hour', 24],
  ['day', 30],
  ['month', 12],
  ['year', Infinity],
]

/** "just now", "12 minutes ago", "3 hours ago", "yesterday". */
export function formatAgo(iso: string, now: Date = new Date()): string {
  let amount = (now.getTime() - Date.parse(iso)) / 60_000
  if (amount < 1) return 'just now'
  for (const [unit, next] of steps) {
    if (amount < next) return relative.format(-Math.floor(amount), unit)
    amount /= next
  }
  return relative.format(-Math.floor(amount), 'year')
}

/** Formats a calendar date (`YYYY-MM-DD`) without shifting it through UTC. */
export function formatDate(iso: ISODate): string {
  return date.format(parseISODate(iso))
}
