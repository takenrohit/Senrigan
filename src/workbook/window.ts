import { daysInMonth, isoDate, type ISODate } from '../lib/dates.ts'

export interface DateRange {
  start: ISODate
  /** `null` when the range is open-ended, as in "Aug 2027 onwards". */
  end: ISODate | null
}

const MONTH = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`
const DAY = String.raw`(\d{1,2})`
const YEAR = String.raw`(\d{4})`
const TO = String.raw`\s*(?:-|to|until|till)\s*`
const OPEN_END = String.raw`\s*(?:onwards?|\+|and (?:later|beyond)|or later)`

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function monthNumber(name: string): number {
  return MONTHS.indexOf(name.slice(0, 3)) + 1
}

function date(year: string, month: string, day: string): ISODate | null {
  const y = Number(year)
  const m = monthNumber(month)
  const d = Number(day)
  return d >= 1 && d <= daysInMonth(y, m) ? isoDate(y, m, d) : null
}

function firstOfMonth(year: string, month: string): ISODate {
  return isoDate(Number(year), monthNumber(month), 1)
}

function lastOfMonth(year: string, month: string): ISODate {
  const m = monthNumber(month)
  return isoDate(Number(year), m, daysInMonth(Number(year), m))
}

/** When a range like "Dec 28 – Jan 4, 2027" gives one year, it belongs to the end. */
function startYear(startMonth: string, endMonth: string, year: string): string {
  return monthNumber(startMonth) > monthNumber(endMonth) ? String(Number(year) - 1) : year
}

function between(start: ISODate | null, end: ISODate | null): DateRange | null {
  return start && end && start <= end ? { start, end } : null
}

function quarter(year: string, q: string): DateRange {
  const lastMonth = Number(q) * 3
  const y = Number(year)
  return {
    start: isoDate(y, lastMonth - 2, 1),
    end: isoDate(y, lastMonth, daysInMonth(y, lastMonth)),
  }
}

/** Capture groups, with `''` for groups that did not take part in the match. */
type Groups = [string, string, string, string, string]
type Build = (groups: Groups) => DateRange | null

const rules = (
  [
    // Dec 17–31, 2026
    [
      `${MONTH} ${DAY}${TO}${DAY},? ${YEAR}`,
      ([m, d1, d2, y]) => between(date(y, m, d1), date(y, m, d2)),
    ],
    // 17–31 Dec 2026
    [
      `${DAY}${TO}${DAY} ${MONTH},? ${YEAR}`,
      ([d1, d2, m, y]) => between(date(y, m, d1), date(y, m, d2)),
    ],
    // Dec 28 – Jan 4, 2027
    [
      `${MONTH} ${DAY}${TO}${MONTH} ${DAY},? ${YEAR}`,
      ([m1, d1, m2, d2, y]) => between(date(startYear(m1, m2, y), m1, d1), date(y, m2, d2)),
    ],
    // 28 Dec – 4 Jan 2027
    [
      `${DAY} ${MONTH}${TO}${DAY} ${MONTH},? ${YEAR}`,
      ([d1, m1, d2, m2, y]) => between(date(startYear(m1, m2, y), m1, d1), date(y, m2, d2)),
    ],
    // Aug 2027 onwards
    [
      `(?:from )?${MONTH},? ${YEAR}${OPEN_END}`,
      ([m, y]) => ({ start: firstOfMonth(y, m), end: null }),
    ],
    // Nov 2026 – Feb 2027, or Jan – Mar 2027
    [
      `${MONTH}(?:,? ${YEAR})?${TO}${MONTH},? ${YEAR}`,
      ([m1, y1, m2, y2]) =>
        between(firstOfMonth(y1 || startYear(m1, m2, y2), m1), lastOfMonth(y2, m2)),
    ],
    // Jan 2027
    [`${MONTH},? ${YEAR}`, ([m, y]) => between(firstOfMonth(y, m), lastOfMonth(y, m))],
    // Q1 2027, or 2027 Q1
    [`q([1-4]),? ${YEAR}|${YEAR} q([1-4])`, ([q1, y1, y2, q2]) => quarter(y1 || y2, q1 || q2)],
    // Jan 5, 2027
    [`${MONTH} ${DAY},? ${YEAR}`, ([m, d, y]) => between(date(y, m, d), date(y, m, d))],
    // 5 Jan 2027
    [`${DAY} ${MONTH},? ${YEAR}`, ([d, m, y]) => between(date(y, m, d), date(y, m, d))],
  ] satisfies [string, Build][]
).map(([source, build]): [RegExp, Build] => [new RegExp(`^(?:${source})$`), build])

const ISO_DATE = /\b(\d{4})-(\d{2})-(\d{2})\b/g

function isoRange(text: string): DateRange | null | undefined {
  const dates = [...text.matchAll(ISO_DATE)].map(([, y = '', m = '', d = '']) => {
    const month = Number(m)
    const day = Number(d)
    return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(Number(y), month)
      ? isoDate(Number(y), month, day)
      : null
  })
  if (dates.length === 0) return undefined
  if (dates.length > 2) return null
  const [start = null, end = start] = dates
  return between(start, end)
}

/**
 * Reads a planning window such as "Dec 17–31, 2026", "Jan 2027", "Q1 2027"
 * or "Aug 2027 onwards". Returns `null` for anything it can't place on a calendar.
 */
export function parseWindow(text: string): DateRange | null {
  const fromIso = isoRange(text)
  if (fromIso !== undefined) return fromIso

  const normalized = text
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/(\d)(?:st|nd|rd|th)\b/g, '$1')
    .replace(/\b([a-z]{3,9})\./g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

  for (const [pattern, build] of rules) {
    const match = pattern.exec(normalized)
    if (match) return build(Array.from({ length: 5 }, (_, i) => match[i + 1] ?? '') as Groups)
  }
  return null
}
