import { describe, expect, it } from 'vitest'
import { buildActivity, relativeLevels, streak, targetLevels, totalOver } from './activity.ts'
import { byId } from './records.ts'
import type { Task, TimeEntry } from './types.ts'

const task = (id: string, completedOn: string | null, done = completedOn !== null): Task => ({
  id,
  sourceId: null,
  goalId: null,
  title: id,
  tags: [],
  notes: null,
  due: null,
  details: [],
  done,
  completedOn,
  order: 0,
  createdAt: '2026-12-01T00:00:00.000Z',
})

const time = (date: string, minutes: number): TimeEntry => ({
  id: `t:${date}`,
  trackId: 't',
  date,
  minutes,
  sourceId: null,
})

describe('buildActivity', () => {
  it('counts completions and minutes per day', () => {
    const activity = buildActivity(
      byId([
        task('a', '2026-12-18'),
        task('b', '2026-12-18'),
        task('c', null),
        task('d', '2026-12-17', false),
      ]),
      byId([time('2026-12-18', 45), time('2026-12-19', 30)]),
    )

    expect(activity.get('2026-12-18')).toMatchObject({ tasks: 2, minutes: 45 })
    expect(activity.get('2026-12-18')?.completed.map((t) => t.id)).toEqual(['a', 'b'])
    expect(activity.get('2026-12-19')).toMatchObject({ tasks: 0, minutes: 30 })
    expect(activity.has('2026-12-17')).toBe(false)
  })
})

describe('streak', () => {
  const activity = buildActivity(
    byId([task('a', '2026-12-16'), task('b', '2026-12-17')]),
    byId([time('2026-12-18', 20)]),
  )

  it('counts back from today', () => {
    expect(streak(activity, '2026-12-18')).toBe(3)
  })

  it('still counts when today has nothing yet', () => {
    expect(streak(activity, '2026-12-19')).toBe(3)
  })

  it('breaks after a missed day', () => {
    expect(streak(activity, '2026-12-20')).toBe(0)
  })
})

describe('totalOver', () => {
  it('sums the days ending on a date', () => {
    const activity = buildActivity(
      byId([task('a', '2026-12-12'), task('b', '2026-12-13'), task('c', '2026-12-19')]),
      byId([time('2026-12-15', 50)]),
    )
    expect(totalOver(activity, '2026-12-19', 7)).toEqual({ tasks: 2, minutes: 50 })
  })
})

describe('levels', () => {
  it('scales to the busiest day, with a floor of four', () => {
    const few = relativeLevels([1, 2])
    expect([0, 1, 2, 3, 4, 9].map(few)).toEqual([0, 1, 2, 3, 4, 4])

    const many = relativeLevels([12])
    expect([1, 4, 7, 10, 12].map(many)).toEqual([1, 2, 3, 4, 4])
  })

  it('steps through a daily target', () => {
    const level = targetLevels(240)
    expect([0, 30, 60, 200, 240, 300].map(level)).toEqual([0, 1, 2, 3, 4, 4])
  })
})
