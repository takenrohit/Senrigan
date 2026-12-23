import type { Contest } from './cpApi.ts'
import { platformNames } from './problems.ts'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

/**
 * How close a contest is. `later` is more than a day away, `today` within a
 * day, `soon` within an hour, `now` within ten minutes, and `live` running.
 */
export type Urgency = 'later' | 'today' | 'soon' | 'now' | 'live'

export interface ContestTiming {
  urgency: Urgency
  /** Until it starts, or until it ends when it's live. */
  msLeft: number
  /** 0 to 1: how far through the last day before it starts, or through the contest when live. */
  progress: number
}

export function timingOf(contest: Contest, now: Date): ContestTiming | null {
  const start = Date.parse(contest.startsAt)
  const end = Date.parse(contest.endsAt)
  const at = now.getTime()
  if (at >= end) return null
  if (at >= start) {
    return { urgency: 'live', msLeft: end - at, progress: (at - start) / (end - start) }
  }
  const msLeft = start - at
  const urgency: Urgency =
    msLeft <= 10 * MINUTE ? 'now' : msLeft <= HOUR ? 'soon' : msLeft <= DAY ? 'today' : 'later'
  return { urgency, msLeft, progress: msLeft >= DAY ? 0 : 1 - msLeft / DAY }
}

/** "under a minute", "12 min", "3 h 5 min", "2 d 4 h". */
export function formatTimeLeft(ms: number): string {
  const minutes = Math.ceil(ms / MINUTE)
  if (minutes <= 1) return 'under a minute'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    const rest = minutes % 60
    return rest ? `${hours} h ${rest} min` : `${hours} h`
  }
  const days = Math.floor(hours / 24)
  const rest = hours % 24
  return rest ? `${days} d ${rest} h` : `${days} d`
}

/** "in 3 h 5 min", or "Live, ends in 40 min". */
export function describeTiming(timing: ContestTiming): string {
  const left = formatTimeLeft(timing.msLeft)
  return timing.urgency === 'live' ? `Live, ends in ${left}` : `in ${left}`
}

/** iCalendar text values escape backslashes, semicolons, commas and line breaks. */
function escapeText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

/** Lines longer than 75 characters continue on the next line after a space. */
function fold(line: string): string {
  if (line.length <= 75) return line
  const parts = [line.slice(0, 75)]
  for (let i = 75; i < line.length; i += 74) parts.push(` ${line.slice(i, i + 74)}`)
  return parts.join('\r\n')
}

function stamp(date: Date | string): string {
  return new Date(date)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')
}

/** A one-event calendar file for the contest, with a reminder 15 minutes before it starts. */
export function icsFor(contest: Contest, now: Date = new Date()): string {
  const platform = platformNames[contest.platform]
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Senrigan//Contests//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${contest.platform}-${contest.id}@senrigan`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(contest.startsAt)}`,
    `DTEND:${stamp(contest.endsAt)}`,
    `SUMMARY:${escapeText(contest.title)}`,
    `DESCRIPTION:${escapeText(`${platform} contest: ${contest.url}`)}`,
    `URL:${contest.url}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(`${contest.title} starts in 15 minutes`)}`,
    'TRIGGER:-PT15M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(fold).join('\r\n')}\r\n`
}

export function icsHref(contest: Contest): string {
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(icsFor(contest))}`
}

const startFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
})

/** "Sun, 27 Dec, 8:00 am", in the browser's time zone. */
export function formatStart(contest: Contest): string {
  return startFormat.format(new Date(contest.startsAt))
}
