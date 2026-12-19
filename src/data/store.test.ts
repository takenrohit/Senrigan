import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildWorkbook } from '../test/workbooks.ts'
import { analyzeWorkbook } from '../workbook/analyze.ts'
import { defaultKinds } from '../workbook/extract.ts'
import { readWorkbook } from '../workbook/read.ts'
import { memoryRepository } from './repository.ts'
import { createAppStore } from './store.ts'

const analysis = analyzeWorkbook(
  readWorkbook(
    buildWorkbook([
      {
        name: 'Tasks',
        rows: [
          ['Task', 'Status'],
          ['Write docs', 'Done'],
          ['Ship', 'Not started'],
        ],
      },
    ]),
    'tasks.xlsx',
  ),
)

describe('app store', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('loads saved records', async () => {
    const repository = memoryRepository()
    const store = createAppStore(repository)
    await store.getState().importWorkbook(analysis, defaultKinds(analysis))

    const reloaded = createAppStore(repository)
    expect(reloaded.getState().status).toBe('loading')
    await reloaded.getState().hydrate()

    expect(reloaded.getState().status).toBe('ready')
    expect(Object.values(reloaded.getState().tasks).map((task) => task.title)).toEqual([
      'Write docs',
      'Ship',
    ])
  })

  it('reports storage it cannot open', async () => {
    const store = createAppStore({
      load: () => Promise.reject(new Error('blocked')),
      apply: () => Promise.resolve(),
    })
    await store.getState().hydrate()
    expect(store.getState().status).toBe('unavailable')
  })

  it('leaves state alone when an import fails to save', async () => {
    const repository = memoryRepository()
    const store = createAppStore(repository)
    repository.failNext()

    await expect(store.getState().importWorkbook(analysis, defaultKinds(analysis))).rejects.toThrow(
      'Write failed',
    )
    expect(store.getState().tasks).toEqual({})
    expect(store.getState().sources).toEqual({})
  })

  it('removes an imported file', async () => {
    const store = createAppStore(memoryRepository())
    const { source } = await store.getState().importWorkbook(analysis, defaultKinds(analysis))

    await store.getState().removeSource(source.id)

    expect(store.getState().sources).toEqual({})
    expect(store.getState().tasks).toEqual({})
  })

  it('shows toasts and lets them animate out', () => {
    vi.useFakeTimers()
    const store = createAppStore(memoryRepository())

    store.getState().notify({ message: 'Imported 2 tasks' })
    const [toast] = store.getState().toasts
    expect(toast).toMatchObject({ message: 'Imported 2 tasks', tone: 'neutral' })

    store.getState().dismiss(toast!.id)
    expect(store.getState().toasts[0]?.leaving).toBe(true)
    vi.runAllTimers()
    expect(store.getState().toasts).toEqual([])
  })
})
