import { describe, expect, it, vi } from 'vitest'
import { memoryCpApi } from '../../test/memoryCpApi.ts'
import type { App } from '../store.ts'
import type { CpData, Problem } from './cpApi.ts'
import {
  createCpStore,
  describeImport,
  difficultyOf,
  itemsOf,
  titleOf,
  topicOf,
} from './cpStore.ts'

const twoSum: Problem = {
  platform: 'leetcode',
  slug: 'two-sum',
  title: 'Two Sum',
  difficulty: 'Easy',
  rating: null,
  tags: ['Array', 'Hash Table'],
}

const seed: Partial<CpData> = {
  handles: [{ platform: 'codeforces', handle: 'rohit_cf', verified: false }],
  lists: [{ id: 'graphs', title: 'Graphs', position: 0 }],
  items: [
    {
      id: 'b',
      listId: 'graphs',
      platform: 'codeforces',
      slug: '1950-A',
      topic: null,
      difficulty: null,
      remarks: '',
      position: 1,
    },
    {
      id: 'a',
      listId: 'graphs',
      platform: 'leetcode',
      slug: 'two-sum',
      topic: null,
      difficulty: null,
      remarks: '',
      position: 0,
    },
  ],
  solves: [
    { platform: 'codeforces', slug: '1950-A', solvedAt: '2026-12-01T10:00:00Z', source: 'manual' },
  ],
}

async function setUp(data: Partial<CpData> = seed) {
  const api = memoryCpApi(data, [twoSum])
  const notify = vi.fn<App['notify']>()
  const store = createCpStore(api, { notify, now: () => new Date('2026-12-20T09:00:00Z') })
  await store.getState().load()
  // Problem details arrive after the load.
  await vi.waitFor(() => expect(store.getState().problems['leetcode:two-sum']).toBeDefined())
  return { api, notify, store, state: () => store.getState() }
}

const slugs = (items: { slug: string }[]) => items.map((item) => item.slug)

describe('cp store', () => {
  it('loads the account’s handles, lists and solves, then problem details', async () => {
    const { state } = await setUp()

    expect(state().status).toBe('ready')
    expect(state().handles.codeforces?.handle).toBe('rohit_cf')
    expect(slugs(itemsOf(state().items, 'graphs'))).toEqual(['two-sum', '1950-A'])
    expect(state().solves['codeforces:1950-A']).toBeDefined()
    expect(titleOf(state(), { platform: 'leetcode', slug: 'two-sum' })).toBe('Two Sum')
    // Unknown to the cache, so the title comes from the slug.
    expect(titleOf(state(), { platform: 'codeforces', slug: '1950-A' })).toBe('1950A')
  })

  it('says so when the backend can’t be reached', async () => {
    const api = memoryCpApi()
    api.fail()
    const store = createCpStore(api, { notify: vi.fn<App['notify']>() })
    await store.getState().load()
    expect(store.getState().status).toBe('unavailable')
  })

  it('saves, changes and removes a handle', async () => {
    const { api, state } = await setUp()

    expect(await state().saveHandle('leetcode', 'bad name!')).toMatch(/letters, digits/)
    expect(await state().saveHandle('leetcode', '  rohit_k ')).toBeNull()
    expect(await state().saveHandle('codeforces', 'rohit_new')).toBeNull()
    expect(api.data.handles.map((row) => row.handle)).toEqual(['rohit_new', 'rohit_k'])

    expect(await state().removeHandle('leetcode')).toBeNull()
    expect(state().handles.leetcode).toBeUndefined()
  })

  it('creates a list after the last one', async () => {
    const { api, state } = await setUp()

    expect(await state().createList('   ')).toBe('Name the list.')
    expect(await state().createList('Dynamic programming')).toBeNull()

    expect(state().lists.map((list) => list.title)).toEqual(['Graphs', 'Dynamic programming'])
    expect(api.data.lists.at(-1)?.position).toBe(1)
  })

  it('adds a problem from a link, once', async () => {
    const { api, state } = await setUp()

    expect(await state().addProblem('graphs', 'not a link')).toMatch(/Paste a link/)
    expect(await state().addProblem('graphs', 'https://leetcode.com/problems/two-sum/')).toBe(
      'Two Sum is already in this list.',
    )
    expect(
      await state().addProblem('graphs', 'https://codeforces.com/contest/1951/problem/B'),
    ).toBeNull()

    expect(slugs(itemsOf(state().items, 'graphs'))).toEqual(['two-sum', '1950-A', '1951-B'])
    expect(api.data.items.at(-1)).toMatchObject({ slug: '1951-B', position: 2 })
  })

  it('ticks a problem off by hand, and back', async () => {
    const { api, state } = await setUp()
    const ref = { platform: 'leetcode', slug: 'two-sum' } as const

    state().toggleSolved(ref)
    expect(state().solves['leetcode:two-sum']).toMatchObject({
      solvedAt: '2026-12-20T09:00:00.000Z',
      source: 'manual',
    })
    await vi.waitFor(() => expect(api.data.solves).toHaveLength(2))

    state().toggleSolved(ref)
    expect(state().solves['leetcode:two-sum']).toBeUndefined()
    await vi.waitFor(() => expect(api.data.solves).toHaveLength(1))
  })

  it('undoes a tick that couldn’t be saved', async () => {
    const { api, notify, state } = await setUp()
    api.fail()

    state().toggleSolved({ platform: 'leetcode', slug: 'two-sum' })
    expect(state().solves['leetcode:two-sum']).toBeDefined()

    await vi.waitFor(() => expect(state().solves['leetcode:two-sum']).toBeUndefined())
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' }))
  })

  it('reorders a list', async () => {
    const { api, state } = await setUp()

    state().moveItems('graphs', ['b', 'a'])

    expect(slugs(itemsOf(state().items, 'graphs'))).toEqual(['1950-A', 'two-sum'])
    await vi.waitFor(() =>
      expect(Object.fromEntries(api.data.items.map((item) => [item.id, item.position]))).toEqual({
        a: 1,
        b: 0,
      }),
    )
  })

  it('removes a problem, with an undo', async () => {
    const { api, notify, state } = await setUp()

    state().deleteItem('a')
    expect(slugs(itemsOf(state().items, 'graphs'))).toEqual(['1950-A'])
    await vi.waitFor(() => expect(api.data.items).toHaveLength(1))

    const toast = notify.mock.calls[0]![0]
    expect(toast.message).toBe('Removed “Two Sum”.')
    toast.action?.run()
    await vi.waitFor(() =>
      expect(slugs(itemsOf(state().items, 'graphs'))).toEqual(['two-sum', '1950-A']),
    )
  })

  it('deletes a list with its problems, and puts it back if that fails', async () => {
    const { api, state } = await setUp()
    api.fail()

    state().deleteList('graphs')
    expect(state().lists).toEqual([])
    expect(state().items).toEqual([])

    await vi.waitFor(() => expect(state().lists).toHaveLength(1))
    expect(itemsOf(state().items, 'graphs')).toHaveLength(2)
  })

  it('imports a plan in one call, then shows the result', async () => {
    const { api, notify, state } = await setUp()

    const error = await state().importPlan({
      lists: [
        {
          title: 'graphs',
          existingId: 'graphs',
          alreadyListed: 1,
          remarksFor: [],
          items: [
            {
              platform: 'leetcode',
              slug: 'course-schedule',
              topic: 'BFS',
              difficulty: null,
              remarks: '',
            },
          ],
        },
        {
          title: 'Dynamic programming',
          existingId: null,
          alreadyListed: 0,
          remarksFor: [],
          items: [
            {
              platform: 'leetcode',
              slug: 'climbing-stairs',
              topic: null,
              difficulty: null,
              remarks: '',
            },
          ],
        },
      ],
      solves: [{ platform: 'leetcode', slug: 'climbing-stairs', solvedAt: '2026-12-01T12:00:00Z' }],
    })

    expect(error).toBeNull()
    expect(slugs(itemsOf(state().items, 'graphs'))).toEqual([
      'two-sum',
      '1950-A',
      'course-schedule',
    ])
    expect(state().lists.map((list) => list.title)).toEqual(['Graphs', 'Dynamic programming'])
    expect(state().solves['leetcode:climbing-stairs']).toBeDefined()
    expect(api.data.items.find((item) => item.slug === 'course-schedule')?.topic).toBe('BFS')
    expect(notify).toHaveBeenLastCalledWith({
      message: 'Added 2 problems in 1 new list, and ticked off 1 problem.',
    })
  })

  it('changes nothing when an import can’t be saved', async () => {
    const { api, state } = await setUp()
    api.fail()

    const error = await state().importPlan({
      lists: [
        {
          title: 'New',
          existingId: null,
          alreadyListed: 0,
          remarksFor: [],
          items: [
            {
              platform: 'leetcode',
              slug: 'climbing-stairs',
              topic: null,
              difficulty: null,
              remarks: '',
            },
          ],
        },
      ],
      solves: [],
    })

    expect(error).toMatch(/nothing was changed/)
    expect(state().lists.map((list) => list.title)).toEqual(['Graphs'])
  })

  it('shows the platform’s difficulty over a sheet’s, and the sheet’s when the platform has none', async () => {
    const { state } = await setUp()
    const item = (id: string) => state().items.find((candidate) => candidate.id === id)!

    // Two Sum is Easy in the problem cache; 1950-A isn't in it.
    expect(difficultyOf(state(), { ...item('a'), difficulty: 'Hard' })).toBe('Easy')
    expect(difficultyOf(state(), { ...item('b'), difficulty: 'Medium' })).toBe('Medium')
    expect(difficultyOf(state(), item('b'))).toBeNull()
  })

  it('saves a problem’s remarks, trimmed', async () => {
    const { api, state } = await setUp()

    state().setRemarks('a', '  Use a hash map.\nOff-by-one on the second pass.  ')

    expect(state().items.find((item) => item.id === 'a')?.remarks).toBe(
      'Use a hash map.\nOff-by-one on the second pass.',
    )
    await vi.waitFor(() =>
      expect(api.data.items.find((item) => item.id === 'a')?.remarks).toBe(
        'Use a hash map.\nOff-by-one on the second pass.',
      ),
    )
  })

  it('puts the remarks back when they couldn’t be saved', async () => {
    const { api, notify, state } = await setUp()
    api.fail()

    state().setRemarks('a', 'Lost')

    await vi.waitFor(() => expect(state().items.find((item) => item.id === 'a')?.remarks).toBe(''))
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' }))
  })

  it('imports remarks for listed problems that have none', async () => {
    const { api, notify, state } = await setUp()

    const error = await state().importPlan({
      lists: [
        {
          title: 'Graphs',
          existingId: 'graphs',
          alreadyListed: 1,
          items: [],
          remarksFor: [{ platform: 'leetcode', slug: 'two-sum', remarks: 'From the sheet' }],
        },
      ],
      solves: [],
    })

    expect(error).toBeNull()
    expect(state().items.find((item) => item.id === 'a')?.remarks).toBe('From the sheet')
    expect(api.data.items).toHaveLength(2)
    expect(notify).toHaveBeenLastCalledWith({
      message: 'Added remarks to 1 problem you already had.',
    })
  })

  it('uses the problem’s first tag as its topic until the user sets one', async () => {
    const { state } = await setUp()
    const item = () => state().items.find((candidate) => candidate.id === 'a')!

    expect(topicOf(state(), item())).toBe('Array')
    state().setTopic('a', ' Hashing ')
    expect(topicOf(state(), item())).toBe('Hashing')
    state().setTopic('a', '')
    expect(topicOf(state(), item())).toBe('Array')
  })
})

describe('describeImport', () => {
  it.each([
    [
      { listsCreated: 17, itemsAdded: 241, remarksAdded: 0, solvesAdded: 0 },
      'Added 241 problems in 17 new lists.',
    ],
    [
      { listsCreated: 0, itemsAdded: 3, remarksAdded: 0, solvesAdded: 2 },
      'Added 3 problems, and ticked off 2 problems.',
    ],
    [{ listsCreated: 0, itemsAdded: 0, remarksAdded: 0, solvesAdded: 1 }, 'Ticked off 1 problem.'],
    [
      { listsCreated: 1, itemsAdded: 4, remarksAdded: 2, solvesAdded: 1 },
      'Added 4 problems in 1 new list, added remarks to 2 problems you already had, and ticked off 1 problem.',
    ],
    [{ listsCreated: 0, itemsAdded: 0, remarksAdded: 0, solvesAdded: 0 }, 'Nothing new to add.'],
  ])('%j', (result, message) => {
    expect(describeImport(result)).toBe(message)
  })
})
