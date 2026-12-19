import { describe, expect, it } from 'vitest'
import { parseWindow } from './window.ts'

describe('parseWindow', () => {
  it.each([
    ['Dec 17–31, 2026', '2026-12-17', '2026-12-31'],
    ['17-31 Dec 2026', '2026-12-17', '2026-12-31'],
    ['Jan 2027', '2027-01-01', '2027-01-31'],
    ['February 2028', '2028-02-01', '2028-02-29'],
    ['Sept. 2027', '2027-09-01', '2027-09-30'],
    ['Nov 2026 – Feb 2027', '2026-11-01', '2027-02-28'],
    ['Jan–Mar 2027', '2027-01-01', '2027-03-31'],
    ['Nov - Jan 2027', '2026-11-01', '2027-01-31'],
    ['Dec 28 – Jan 4, 2027', '2026-12-28', '2027-01-04'],
    ['28 Dec to 4 Jan 2027', '2026-12-28', '2027-01-04'],
    ['Q1 2027', '2027-01-01', '2027-03-31'],
    ['2027 Q4', '2027-10-01', '2027-12-31'],
    ['Jan 5th, 2027', '2027-01-05', '2027-01-05'],
    ['5 January 2027', '2027-01-05', '2027-01-05'],
    ['2027-01-05 to 2027-02-01', '2027-01-05', '2027-02-01'],
    ['2027-03-09', '2027-03-09', '2027-03-09'],
  ])('reads %s', (text, start, end) => {
    expect(parseWindow(text)).toEqual({ start, end })
  })

  it('leaves the end open for "onwards" windows', () => {
    expect(parseWindow('Aug 2027 onwards')).toEqual({ start: '2027-08-01', end: null })
    expect(parseWindow('from Sep 2027+')).toEqual({ start: '2027-09-01', end: null })
  })

  it.each(['', 'Phase 1', 'Someday', 'Feb 30, 2027', 'Dec 31–17, 2026', '2027-13-01', 'Jan'])(
    'rejects %j',
    (text) => {
      expect(parseWindow(text)).toBeNull()
    },
  )
})
