import { describe, expect, it } from 'vitest'
import { describeTiming, formatTimeLeft, icsFor, timingOf } from './contests.ts'
import type { Contest } from './cpApi.ts'

const now = new Date('2026-12-26T12:00:00Z')
const minutes = (n: number) => new Date(+now + n * 60_000).toISOString()

function contest(startsIn: number, lasts = 90): Contest {
  return {
    platform: 'leetcode',
    id: 'weekly-contest-534',
    title: 'Weekly Contest 534',
    startsAt: minutes(startsIn),
    endsAt: minutes(startsIn + lasts),
    url: 'https://leetcode.com/contest/weekly-contest-534/',
  }
}

describe('timingOf', () => {
  it.each([
    [3 * 24 * 60, 'later', 0],
    [12 * 60, 'today', 0.5],
    [45, 'soon', 1 - 45 / (24 * 60)],
    [5, 'now', 1 - 5 / (24 * 60)],
  ])('a contest %i minutes away is %s', (startsIn, urgency, progress) => {
    const timing = timingOf(contest(startsIn), now)
    expect(timing?.urgency).toBe(urgency)
    expect(timing?.progress).toBeCloseTo(progress)
  })

  it('counts down to the end of a running contest', () => {
    expect(timingOf(contest(-30), now)).toEqual({
      urgency: 'live',
      msLeft: 60 * 60_000,
      progress: 1 / 3,
    })
  })

  it('has nothing for a finished contest', () => {
    expect(timingOf(contest(-120), now)).toBeNull()
  })
})

describe('formatTimeLeft', () => {
  it.each([
    [20_000, 'under a minute'],
    [12 * 60_000, '12 min'],
    [3 * 3_600_000 + 5 * 60_000, '3 h 5 min'],
    [2 * 3_600_000, '2 h'],
    [2 * 86_400_000 + 4 * 3_600_000, '2 d 4 h'],
    [86_400_000, '1 d'],
  ])('%i ms is %s', (ms, text) => {
    expect(formatTimeLeft(ms)).toBe(text)
  })

  it('says when a contest is live', () => {
    expect(describeTiming(timingOf(contest(-30), now)!)).toBe('Live, ends in 1 h')
    expect(describeTiming(timingOf(contest(45), now)!)).toBe('in 45 min')
  })
})

describe('icsFor', () => {
  it('writes one event with a reminder 15 minutes before', () => {
    const ics = icsFor(contest(60), now)
    const lines = ics.split('\r\n')

    expect(ics.endsWith('\r\n')).toBe(true)
    expect(lines).toEqual(
      expect.arrayContaining([
        'BEGIN:VEVENT',
        'UID:leetcode-weekly-contest-534@senrigan',
        'DTSTAMP:20261226T120000Z',
        'DTSTART:20261226T130000Z',
        'DTEND:20261226T143000Z',
        'SUMMARY:Weekly Contest 534',
        'URL:https://leetcode.com/contest/weekly-contest-534/',
        'TRIGGER:-PT15M',
      ]),
    )
  })

  it('escapes commas and semicolons, and folds long lines', () => {
    const ics = icsFor(
      {
        ...contest(60),
        platform: 'codeforces',
        id: '2299',
        title:
          '2026-2027 ICPC, SWERC (Unrated, Online Mirror, ICPC Rules; Teams Preferred) and a long tail',
      },
      now,
    )

    expect(ics).toContain(
      'SUMMARY:2026-2027 ICPC\\, SWERC (Unrated\\, Online Mirror\\, ICPC Rules\\;',
    )
    for (const line of ics.split('\r\n')) expect(line.length).toBeLessThanOrEqual(75)
    // Unfolding gives the line back.
    expect(ics.replace(/\r\n /g, '')).toContain('Teams Preferred) and a long tail\r\n')
  })
})
