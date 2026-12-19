import { describe, expect, it } from 'vitest'
import { byId } from './records.ts'
import { groupTasks, progressOf } from './selectors.ts'
import type { Goal, Source, Task } from './types.ts'

const source = (id: string, importedAt: string): Source => ({
  id,
  fileName: id,
  importedAt,
  sheets: [],
})

const goal = (id: string, sourceId: string, order: number): Goal => ({
  id,
  sourceId,
  key: id,
  code: null,
  title: id,
  outcome: null,
  window: null,
  details: [],
  order,
})

const task = (id: string, goalId: string | null, order: number, done = false): Task => ({
  id,
  sourceId: null,
  goalId,
  title: id,
  tags: [],
  notes: null,
  due: null,
  details: [],
  done,
  completedOn: null,
  order,
  createdAt: '2027-01-01T00:00:00.000Z',
})

describe('groupTasks', () => {
  it('orders goals by import, then position, and tasks by position', () => {
    const sources = byId([source('new', '2027-02-01'), source('old', '2027-01-01')])
    const goals = byId([goal('b', 'old', 1), goal('a', 'old', 0), goal('c', 'new', 0)])
    const tasks = byId([task('a2', 'a', 1, true), task('a1', 'a', 0), task('c1', 'c', 0)])

    const groups = groupTasks(goals, tasks, sources)

    expect(
      groups.map((group) => [group.goal?.id, group.tasks.map((t) => t.id), group.done]),
    ).toEqual([
      ['a', ['a1', 'a2'], 1],
      ['b', [], 0],
      ['c', ['c1'], 0],
    ])
  })

  it('collects tasks without a goal, or with a missing one, at the end', () => {
    const groups = groupTasks({}, byId([task('x', null, 0), task('y', 'gone', 1)]), {})

    expect(groups).toHaveLength(1)
    expect(groups[0]?.goal).toBeNull()
    expect(groups[0]?.tasks.map((t) => t.id)).toEqual(['x', 'y'])
  })
})

describe('progressOf', () => {
  it('counts done tasks', () => {
    expect(progressOf([task('a', null, 0, true), task('b', null, 1)])).toEqual({
      done: 1,
      total: 2,
      ratio: 0.5,
    })
    expect(progressOf([])).toEqual({ done: 0, total: 0, ratio: 0 })
  })
})
