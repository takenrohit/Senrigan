import { describe, expect, it, vi } from 'vitest'
import { applyChange, emptyRecords } from '../records.ts'
import { memoryRepository } from '../repository.ts'
import type { Task } from '../types.ts'
import {
  cloudRepository,
  withLocalUpload,
  type RecordKey,
  type RecordRow,
  type RecordsApi,
} from './cloudRepository.ts'

const task = (id: string): Task => ({
  id,
  sourceId: null,
  goalId: null,
  title: id,
  tags: [],
  notes: null,
  due: null,
  details: [],
  done: false,
  completedOn: null,
  order: 0,
  createdAt: '2027-01-01T00:00:00.000Z',
})

/** Behaves like the records table plus apply_change, for one signed-in user. */
function fakeTable(initial: RecordRow[] = []) {
  const rows = new Map(initial.map((row) => [`${row.collection}/${row.id}`, row]))
  const calls: { puts: RecordRow[]; deletes: RecordKey[] }[] = []
  const api: RecordsApi = {
    async page(from, to) {
      const sorted = [...rows.values()].toSorted((a, b) =>
        `${a.collection}/${a.id}`.localeCompare(`${b.collection}/${b.id}`),
      )
      return sorted.slice(from, to + 1)
    },
    async applyChange(puts, deletes) {
      calls.push({ puts, deletes })
      for (const { collection, id } of deletes) rows.delete(`${collection}/${id}`)
      for (const row of puts) rows.set(`${row.collection}/${row.id}`, row)
    },
  }
  return { api, rows, calls }
}

describe('cloudRepository', () => {
  it('sends a whole change set in one call', async () => {
    const { api, calls } = fakeTable()
    const repository = cloudRepository(api)

    await repository.apply({ put: { tasks: [task('a'), task('b')] }, delete: { goals: ['g1'] } })

    expect(calls).toHaveLength(1)
    expect(calls[0]?.puts.map(({ collection, id }) => `${collection}/${id}`)).toEqual([
      'tasks/a',
      'tasks/b',
    ])
    expect(calls[0]?.deletes).toEqual([{ collection: 'goals', id: 'g1' }])
  })

  it('skips empty change sets', async () => {
    const { api, calls } = fakeTable()
    await cloudRepository(api).apply({ put: { tasks: [] } })
    expect(calls).toHaveLength(0)
  })

  it('loads every page and ignores unknown collections', async () => {
    const tasks = Array.from({ length: 1203 }, (_, i) => task(`t${String(i).padStart(4, '0')}`))
    const { api } = fakeTable([
      ...tasks.map((item) => ({ collection: 'tasks' as const, id: item.id, data: item })),
      { collection: 'widgets' as never, id: 'x', data: {} },
    ])
    const page = vi.spyOn(api, 'page')

    const records = await cloudRepository(api).load()

    expect(Object.keys(records.tasks)).toHaveLength(1203)
    expect(records.tasks.t0042).toEqual(task('t0042'))
    expect(page).toHaveBeenCalledTimes(3)
  })

  it('reads back what it wrote', async () => {
    const { api } = fakeTable()
    const repository = cloudRepository(api)
    await repository.apply({ put: { tasks: [task('a')] } })
    await repository.apply({ put: { tasks: [{ ...task('a'), done: true }] } })

    expect((await repository.load()).tasks).toEqual({ a: { ...task('a'), done: true } })
  })

  it('reports failures to the caller', async () => {
    const api: RecordsApi = {
      page: () => Promise.reject(new Error('backend paused')),
      applyChange: () => Promise.reject(new Error('permission denied')),
    }
    await expect(cloudRepository(api).load()).rejects.toThrow('backend paused')
    await expect(cloudRepository(api).apply({ put: { tasks: [task('a')] } })).rejects.toThrow(
      'permission denied',
    )
  })
})

describe('withLocalUpload', () => {
  const local = () =>
    memoryRepository(applyChange(emptyRecords(), { put: { tasks: [task('mine')] } }))

  it('copies this browser’s records into an empty account', async () => {
    const { api, rows } = fakeTable()
    const onUploaded = vi.fn<(count: number) => void>()

    const records = await withLocalUpload(cloudRepository(api), local(), onUploaded).load()

    expect(records.tasks.mine).toEqual(task('mine'))
    expect(rows.has('tasks/mine')).toBe(true)
    expect(onUploaded).toHaveBeenCalledWith(1)
  })

  it('leaves an account that already has records alone', async () => {
    const { api, rows } = fakeTable([{ collection: 'tasks', id: 'theirs', data: task('theirs') }])
    const onUploaded = vi.fn<(count: number) => void>()

    const records = await withLocalUpload(cloudRepository(api), local(), onUploaded).load()

    expect(Object.keys(records.tasks)).toEqual(['theirs'])
    expect(rows.has('tasks/mine')).toBe(false)
    expect(onUploaded).not.toHaveBeenCalled()
  })

  it('does nothing when both are empty', async () => {
    const { api, calls } = fakeTable()
    const onUploaded = vi.fn<(count: number) => void>()

    await withLocalUpload(cloudRepository(api), memoryRepository(), onUploaded).load()

    expect(calls).toHaveLength(0)
    expect(onUploaded).not.toHaveBeenCalled()
  })

  it('writes later changes to the account', async () => {
    const { api, rows } = fakeTable()
    const repository = withLocalUpload(cloudRepository(api), memoryRepository(), () => {})
    await repository.apply({ put: { tasks: [task('new')] } })
    expect(rows.has('tasks/new')).toBe(true)
  })
})
