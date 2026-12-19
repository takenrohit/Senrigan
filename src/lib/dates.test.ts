import { describe, expect, it } from 'vitest'
import { addDays, daysBetween, daysInMonth, toISODate, weekdayIndex } from './dates.ts'

describe('dates', () => {
  it('formats the local calendar date', () => {
    expect(toISODate(new Date(2026, 11, 19, 23, 59))).toBe('2026-12-19')
  })

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  })

  it('counts whole days between dates', () => {
    expect(daysBetween('2026-12-17', '2026-12-31')).toBe(14)
    expect(daysBetween('2027-01-01', '2026-12-31')).toBe(-1)
  })

  it('knows month lengths, including leap years', () => {
    expect(daysInMonth(2028, 2)).toBe(29)
    expect(daysInMonth(2027, 2)).toBe(28)
    expect(daysInMonth(2026, 12)).toBe(31)
  })

  it('numbers weekdays from Monday', () => {
    expect(weekdayIndex('2026-12-14')).toBe(0)
    expect(weekdayIndex('2026-12-20')).toBe(6)
  })
})
