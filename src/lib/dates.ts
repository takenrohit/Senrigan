/** A calendar date in `YYYY-MM-DD` form, with no time zone attached. */
export type ISODate = string

const DAY_MS = 86_400_000

export function isoDate(year: number, month: number, day: number): ISODate {
  return [
    String(year).padStart(4, '0'),
    String(month).padStart(2, '0'),
    String(day).padStart(2, '0'),
  ].join('-')
}

/** The local calendar date of a `Date`. */
export function toISODate(date: Date): ISODate {
  return isoDate(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

export function todayISO(): ISODate {
  return toISODate(new Date())
}

function parts(iso: ISODate): [number, number, number] {
  const [year = 1970, month = 1, day = 1] = iso.split('-').map(Number)
  return [year, month, day]
}

/** Local midnight on the given date. */
export function parseISODate(iso: ISODate): Date {
  const [year, month, day] = parts(iso)
  return new Date(year, month - 1, day)
}

export function addDays(iso: ISODate, days: number): ISODate {
  const date = parseISODate(iso)
  date.setDate(date.getDate() + days)
  return toISODate(date)
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: ISODate, to: ISODate): number {
  const [fy, fm, fd] = parts(from)
  const [ty, tm, td] = parts(to)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / DAY_MS)
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** Monday is 0 and Sunday is 6. */
export function weekdayIndex(iso: ISODate): number {
  return (parseISODate(iso).getDay() + 6) % 7
}
