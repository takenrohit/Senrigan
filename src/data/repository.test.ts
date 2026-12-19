import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { indexedDbRepository } from './repository.ts'
import type { Task } from './types.ts'

const task: Task = {
  id: 't1',
  sourceId: null,
  goalId: null,
  title: 'Bash scripting',
  tags: ['Learn'],
  notes: null,
  due: null,
  details: [],
  done: false,
  completedOn: null,
  order: 0,
  createdAt: '2027-01-01T00:00:00.000Z',
}

describe('indexedDbRepository', () => {
  it('stores and deletes records', async () => {
    const repository = indexedDbRepository(`senrigan-test-${crypto.randomUUID()}`)

    await repository.apply({ put: { tasks: [task] } })
    expect((await repository.load()).tasks).toEqual({ t1: task })

    await repository.apply({ put: { tasks: [{ ...task, done: true }] } })
    expect((await repository.load()).tasks.t1?.done).toBe(true)

    await repository.apply({ delete: { tasks: ['t1'] } })
    expect((await repository.load()).tasks).toEqual({})
  })

  it('starts empty', async () => {
    const records = await indexedDbRepository(`senrigan-test-${crypto.randomUUID()}`).load()
    expect(records).toEqual({
      sources: {},
      goals: {},
      tasks: {},
      tracks: {},
      timeEntries: {},
      dayNotes: {},
    })
  })
})
