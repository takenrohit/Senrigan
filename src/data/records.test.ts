import { describe, expect, it } from 'vitest'
import { applyChange, emptyRecords, revertChange } from './records.ts'
import type { Change, Records, Task } from './types.ts'

const task = (id: string, done = false): Task => ({
  id,
  sourceId: null,
  goalId: null,
  title: id,
  tags: [],
  notes: null,
  due: null,
  details: [],
  done,
  completedOn: null,
  order: 0,
  createdAt: '2027-01-01T00:00:00.000Z',
})

function withTasks(...tasks: Task[]): Records {
  return applyChange(emptyRecords(), { put: { tasks } })
}

describe('applyChange', () => {
  it('keeps the identity of collections it does not touch', () => {
    const before = withTasks(task('a'))
    const after = applyChange(before, { put: { tasks: [task('b')] } })

    expect(after.goals).toBe(before.goals)
    expect(after.tasks).not.toBe(before.tasks)
    expect(after.tasks.a).toBe(before.tasks.a)
  })
})

describe('revertChange', () => {
  it('restores updated records and removes added ones', () => {
    const before = withTasks(task('a'))
    const change: Change = { put: { tasks: [task('a', true), task('b')] } }
    const after = applyChange(before, change)

    const reverted = revertChange(after, before, after, change)

    expect(reverted.tasks).toEqual({ a: task('a') })
  })

  it('brings back deleted records', () => {
    const before = withTasks(task('a'))
    const change: Change = { delete: { tasks: ['a'] } }
    const after = applyChange(before, change)

    expect(revertChange(after, before, after, change).tasks).toEqual({ a: task('a') })
  })

  it('keeps records that changed again after the failed write', () => {
    const before = withTasks(task('a'), task('b'))
    const change: Change = { put: { tasks: [task('a', true), task('b', true)] } }
    const after = applyChange(before, change)
    const later = applyChange(after, { put: { tasks: [{ ...task('a', true), title: 'renamed' }] } })

    const reverted = revertChange(later, before, after, change)

    expect(reverted.tasks.a?.title).toBe('renamed')
    expect(reverted.tasks.b).toEqual(task('b'))
  })
})
