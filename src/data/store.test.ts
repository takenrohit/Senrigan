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

  describe('task actions', () => {
    async function setup() {
      const repository = memoryRepository()
      const store = createAppStore(repository, { today: () => '2027-01-05' })
      await store.getState().importWorkbook(analysis, defaultKinds(analysis))
      const [docs, ship] = Object.values(store.getState().tasks)
      return { repository, store, docs: docs!, ship: ship! }
    }

    it('ticks a task off at once and saves it in the background', async () => {
      const { repository, store, ship } = await setup()

      store.getState().toggleTask(ship.id)

      expect(store.getState().tasks[ship.id]).toMatchObject({
        done: true,
        completedOn: '2027-01-05',
      })
      expect(repository.records.tasks[ship.id]?.done).toBe(false)
      await vi.waitFor(() => expect(repository.records.tasks[ship.id]?.done).toBe(true))
    })

    it('undoes a change that fails to save and says so', async () => {
      const { repository, store, ship } = await setup()
      repository.failNext()

      store.getState().toggleTask(ship.id)
      expect(store.getState().tasks[ship.id]?.done).toBe(true)

      await vi.waitFor(() => expect(store.getState().tasks[ship.id]?.done).toBe(false))
      expect(store.getState().toasts.at(-1)).toMatchObject({
        message: "Couldn't save that change, so it was undone.",
        tone: 'error',
      })
    })

    it('adds tasks to the end of their goal', async () => {
      const { store, ship } = await setup()

      const task = store
        .getState()
        .addTask({ title: '  Write the changelog ', goalId: ship.goalId })

      expect(task).toMatchObject({ title: 'Write the changelog', order: 2, sourceId: null })
      expect(store.getState().addTask({ title: '   ', goalId: null })).toBeNull()
    })

    it('deletes a task with a way back', async () => {
      const { store, docs } = await setup()

      store.getState().deleteTask(docs.id)
      expect(store.getState().tasks[docs.id]).toBeUndefined()

      const toast = store.getState().toasts.at(-1)
      expect(toast?.message).toBe('Deleted “Write docs”.')
      toast?.action?.run()
      expect(store.getState().tasks[docs.id]).toEqual(docs)
    })

    it('reorders only the tasks whose position changed', async () => {
      const { repository, store, docs, ship } = await setup()
      const apply = vi.spyOn(repository, 'apply')

      store.getState().reorderTasks([ship.id, docs.id])

      expect(store.getState().tasks[ship.id]?.order).toBe(0)
      expect(store.getState().tasks[docs.id]?.order).toBe(1)
      expect(apply).toHaveBeenCalledTimes(1)

      store.getState().reorderTasks([ship.id, docs.id])
      expect(apply).toHaveBeenCalledTimes(1)
    })
  })

  describe('time logging', () => {
    const log = analyzeWorkbook(
      readWorkbook(
        buildWorkbook([
          {
            name: 'Log',
            rows: [
              ['Date', 'DSA (60)'],
              [{ t: 'n', v: 46373, z: 'yyyy-mm-dd' }, 30],
            ],
          },
        ]),
        'log.xlsx',
      ),
    )

    async function setup() {
      const repository = memoryRepository()
      const store = createAppStore(repository)
      await store.getState().importWorkbook(log, defaultKinds(log))
      const [track] = Object.values(store.getState().tracks)
      return { repository, store, track: track! }
    }

    it('sets, replaces and clears minutes for a day', async () => {
      const { repository, store, track } = await setup()
      const id = `${track.id}:2026-12-19`

      store.getState().setMinutes(track.id, '2026-12-19', 45)
      expect(store.getState().timeEntries[id]).toMatchObject({ minutes: 45, sourceId: null })

      store.getState().setMinutes(track.id, '2026-12-19', 0)
      expect(store.getState().timeEntries[id]).toBeUndefined()
      await vi.waitFor(() => expect(repository.records.timeEntries[id]).toBeUndefined())
    })

    it('marks imported minutes as edited once changed here', async () => {
      const { store, track } = await setup()
      const id = `${track.id}:2026-12-17`
      expect(store.getState().timeEntries[id]?.sourceId).not.toBeNull()

      store.getState().setMinutes(track.id, '2026-12-17', 50)

      expect(store.getState().timeEntries[id]).toMatchObject({ minutes: 50, sourceId: null })
    })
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
