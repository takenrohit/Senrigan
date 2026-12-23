/**
 * Row-level security tests for the CP tracker tables, and the app's calls to
 * them, against the local backend. Start it with `aws amplifygen3 local run`,
 * then `npm run test:db`.
 */
import { createClient, type BackendClient } from '@aws-amplifygen3/backend-client-js'
import { beforeAll, describe, expect, it } from 'vitest'
import { amplifyCpApi } from '../src/data/cp/cpApi.ts'

const URL = process.env.AMPLIFY_BACKEND_URL ?? 'http://localhost:3001'
const KEY = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? 'hpk_v1.local'
// The local gateway accepts any SigV4 signature, which is how jobs reach every row.
process.env.AWS_REGION ??= 'us-east-1'

const memory = { auth: { authMode: 'token', sessionStore: 'memory', crossTabSync: false } } as const

async function signUp(name: string): Promise<{ client: BackendClient; id: string }> {
  const client = createClient(URL, KEY, memory)
  const email = `${name}-${crypto.randomUUID()}@example.com`
  const { data, error } = await client.auth.signUp.email({
    email,
    password: 'a long test password',
  })
  if (error || !data.user) throw new Error(`sign-up failed: ${error?.code ?? 'no user'}`)
  return { client, id: data.user.id }
}

const service = createClient(URL, {
  awsCredentialsProvider: async () => ({ accessKeyId: 'local', secretAccessKey: 'local' }),
})
const anon = createClient(URL, KEY, memory)

let alice: Awaited<ReturnType<typeof signUp>>
let bob: Awaited<ReturnType<typeof signUp>>

beforeAll(async () => {
  const health = await fetch(`${URL}/health`).catch(() => null)
  if (!health?.ok) throw new Error(`No backend at ${URL}. Run \`aws amplifygen3 local run\` first.`)
  ;[alice, bob] = await Promise.all([signUp('alice'), signUp('bob')])
})

describe('platform_handles', () => {
  it('lets a user add and read only their own handles', async () => {
    const added = await alice.client
      .from('platform_handles')
      .insert({ platform: 'leetcode', handle: 'alice_lc' })
      .select('user_id, handle, verified_at')
      .single()
    expect(added.error).toBeNull()
    expect(added.data).toEqual({ user_id: alice.id, handle: 'alice_lc', verified_at: null })

    const seenByBob = await bob.client.from('platform_handles').select('handle')
    expect(seenByBob.data).toEqual([])
  })

  it('refuses a user marking their own handle verified', async () => {
    const { error } = await alice.client
      .from('platform_handles')
      .insert({ platform: 'codeforces', handle: 'alice_cf', verified_at: new Date().toISOString() })
    expect(error?.code).toBe('42501')
  })

  it('rejects handles with characters a platform never uses', async () => {
    const { error } = await alice.client
      .from('platform_handles')
      .insert({ platform: 'codeforces', handle: 'robert"); drop table' })
    expect(error?.code).toBe('23514')
  })

  it('refuses CodeChef, which isn’t supported', async () => {
    const handle = await alice.client
      .from('platform_handles')
      .insert({ platform: 'codechef', handle: 'alice_cc' })
    expect(handle.error?.code).toBe('23514')
    const solve = await alice.client
      .from('solves')
      .insert({ platform: 'codechef', slug: 'FLOW001' })
    expect(solve.error?.code).toBe('23514')
  })

  it('lets only one account verify a handle, and drops verification when it changes', async () => {
    await service
      .from('platform_handles')
      .update({ verified_at: new Date().toISOString() })
      .match({ user_id: alice.id, platform: 'leetcode' })
      .throwOnError()

    // Bob can claim the same handle, but verifying it as well is refused.
    await bob.client
      .from('platform_handles')
      .insert({ platform: 'leetcode', handle: 'ALICE_LC' })
      .throwOnError()
    const second = await service
      .from('platform_handles')
      .update({ verified_at: new Date().toISOString() })
      .match({ user_id: bob.id, platform: 'leetcode' })
    expect(second.error?.code).toBe('23505')

    const renamed = await alice.client
      .from('platform_handles')
      .update({ handle: 'alice_new' })
      .eq('platform', 'leetcode')
      .select('handle, verified_at')
      .single()
    expect(renamed.data).toEqual({ handle: 'alice_new', verified_at: null })
  })
})

describe('lists and list_items', () => {
  let listId = ''

  it('creates a private list with an unguessable share link', async () => {
    const { data, error } = await alice.client
      .from('lists')
      .insert({ title: 'Graphs' })
      .select('id, user_id, visibility, share_slug')
      .single()
    expect(error).toBeNull()
    expect(data?.user_id).toBe(alice.id)
    expect(data?.visibility).toBe('private')
    expect(data?.share_slug).toMatch(/^[0-9a-f]{32}$/)
    listId = data!.id
  })

  it('refuses setting the owner or the share link directly', async () => {
    const owner = await alice.client.from('lists').insert({ title: 'Sneaky', user_id: bob.id })
    expect(owner.error?.code).toBe('42501')
    const slug = await alice.client.from('lists').update({ share_slug: 'mine' }).eq('id', listId)
    expect(slug.error?.code).toBe('42501')
  })

  it('hides a list from other users and ignores their changes', async () => {
    expect((await bob.client.from('lists').select('id').eq('id', listId)).data).toEqual([])
    const update = await bob.client
      .from('lists')
      .update({ title: 'Mine now' })
      .eq('id', listId)
      .select('id')
    expect(update.data).toEqual([])
    const removed = await bob.client.from('lists').delete().eq('id', listId).select('id')
    expect(removed.data).toEqual([])
  })

  it('adds items only to the user’s own lists', async () => {
    const own = await alice.client
      .from('list_items')
      .insert({ list_id: listId, platform: 'leetcode', slug: 'course-schedule', position: 0 })
      .select('user_id')
      .single()
    expect(own.error).toBeNull()
    expect(own.data?.user_id).toBe(alice.id)

    const intoAlices = await bob.client
      .from('list_items')
      .insert({ list_id: listId, platform: 'leetcode', slug: 'two-sum' })
    expect(intoAlices.error).not.toBeNull()

    // The gateway reports a signed-in user's unique-key clash as a write conflict.
    const duplicate = await alice.client
      .from('list_items')
      .insert({ list_id: listId, platform: 'leetcode', slug: 'course-schedule' })
    expect(duplicate.error?.code).toBe('WRITE_CONFLICT')
  })

  it('reorders a list’s items in one call, for the owner only', async () => {
    const added = await alice.client
      .from('list_items')
      .insert([
        { list_id: listId, platform: 'leetcode', slug: 'number-of-islands', position: 1 },
        { list_id: listId, platform: 'codeforces', slug: '1950-A', position: 2 },
      ])
      .select('id')
      .throwOnError()
    const course = await alice.client
      .from('list_items')
      .select('id')
      .eq('slug', 'course-schedule')
      .single()
      .throwOnError()
    const [islands, cf] = added.data!.map((row) => row.id as string)
    const reversed = [cf, islands, course.data!.id as string]

    const order = async (client: BackendClient) =>
      (
        await client
          .from('list_items')
          .select('slug')
          .eq('list_id', listId)
          .order('position')
          .throwOnError()
      ).data!.map((row) => row.slug)

    // Bob's call runs under his own row-level security, so it finds nothing to change.
    const bobs = await bob.client.rpc('reorder_list_items', { list: listId, item_ids: reversed })
    expect(bobs.error).toBeNull()
    expect(await order(alice.client)).toEqual(['course-schedule', 'number-of-islands', '1950-A'])

    await alice.client
      .rpc('reorder_list_items', { list: listId, item_ids: reversed })
      .throwOnError()
    expect(await order(alice.client)).toEqual(['1950-A', 'number-of-islands', 'course-schedule'])

    const signedOut = await anon.rpc('reorder_list_items', { list: listId, item_ids: reversed })
    expect(signedOut.error).not.toBeNull()
  })

  it('removes a list’s items with it', async () => {
    await alice.client.from('lists').delete().eq('id', listId).throwOnError()
    const items = await service.from('list_items').select('id').eq('list_id', listId)
    expect(items.data).toEqual([])
  })
})

describe('solves', () => {
  it('records manual solves and lets the user edit notes', async () => {
    const added = await alice.client
      .from('solves')
      .insert({ platform: 'codeforces', slug: '1950-A', solved_at: '2026-12-01T10:00:00Z' })
      .select('source')
      .single()
    expect(added.data?.source).toBe('manual')

    const noted = await alice.client
      .from('solves')
      .update({ notes: 'Prefix sums' })
      .match({ platform: 'codeforces', slug: '1950-A' })
      .select('notes')
      .single()
    expect(noted.data?.notes).toBe('Prefix sums')
  })

  it('refuses a user claiming a solve came from a sync', async () => {
    const { error } = await alice.client
      .from('solves')
      .insert({ platform: 'leetcode', slug: 'two-sum', source: 'sync' })
    expect(error?.code).toBe('42501')
  })

  it('keeps solves private', async () => {
    expect((await bob.client.from('solves').select('slug')).data).toEqual([])
    expect((await anon.from('solves').select('slug')).error).not.toBeNull()
  })
})

describe('problem_cache', () => {
  it('is written by jobs and readable by everyone, signed in or not', async () => {
    await service
      .from('problem_cache')
      .upsert({
        platform: 'leetcode',
        slug: 'two-sum',
        title: 'Two Sum',
        difficulty: 'Easy',
        tags: ['Array', 'Hash Table'],
        url: 'https://leetcode.com/problems/two-sum/',
      })
      .throwOnError()

    const read = await anon
      .from('problem_cache')
      .select('title, tags')
      .eq('slug', 'two-sum')
      .single()
    expect(read.data).toEqual({ title: 'Two Sum', tags: ['Array', 'Hash Table'] })

    const write = await alice.client
      .from('problem_cache')
      .update({ title: 'Changed' })
      .eq('slug', 'two-sum')
    expect(write.error?.code).toBe('42501')
  })
})

describe('the app’s CP calls', () => {
  it('save and load everything the CP page shows', async () => {
    const carol = await signUp('carol')
    const api = amplifyCpApi(carol.client)
    await service
      .from('problem_cache')
      .upsert({
        platform: 'leetcode',
        slug: 'two-sum',
        title: 'Two Sum',
        difficulty: 'Easy',
        tags: ['Array'],
        url: 'https://leetcode.com/problems/two-sum/',
      })
      .throwOnError()

    expect(await api.addHandle('leetcode', 'carol_lc')).toEqual({
      platform: 'leetcode',
      handle: 'carol_lc',
      verified: false,
    })
    await api.changeHandle('leetcode', 'carol_new')
    const list = await api.createList('Graphs', 0)
    await api.renameList(list.id, 'Graph theory')
    const twoSum = await api.addItem({
      listId: list.id,
      platform: 'leetcode',
      slug: 'two-sum',
      topic: null,
      difficulty: null,
      remarks: '',
      position: 0,
    })
    const cf = await api.addItem({
      listId: list.id,
      platform: 'codeforces',
      slug: '1950-A',
      topic: null,
      difficulty: 'Easy',
      remarks: '',
      position: 1,
    })
    await api.setTopic(twoSum.id, 'Hashing')
    await api.reorderItems(list.id, [cf.id, twoSum.id])
    await api.addSolve({ platform: 'leetcode', slug: 'two-sum' }, '2026-12-20T09:00:00.000Z')

    const data = await api.load()
    expect(data.handles).toEqual([{ platform: 'leetcode', handle: 'carol_new', verified: false }])
    expect(data.lists).toEqual([{ id: list.id, title: 'Graph theory', position: 0 }])
    expect(
      data.items
        .sort((a, b) => a.position - b.position)
        .map(({ slug, topic, difficulty, position }) => ({ slug, topic, difficulty, position })),
    ).toEqual([
      { slug: '1950-A', topic: null, difficulty: 'Easy', position: 0 },
      { slug: 'two-sum', topic: 'Hashing', difficulty: null, position: 1 },
    ])

    // Difficulty is set when an item is added, and never edited afterwards.
    const edit = await carol.client
      .from('list_items')
      .update({ difficulty: 'Hard' })
      .eq('id', cf.id)
    expect(edit.error?.code).toBe('42501')
    const bad = await carol.client
      .from('list_items')
      .insert({ list_id: list.id, platform: 'leetcode', slug: 'lru-cache', difficulty: 'Brutal' })
    expect(bad.error?.code).toBe('23514')
    expect(data.solves).toEqual([
      {
        platform: 'leetcode',
        slug: 'two-sum',
        solvedAt: expect.stringMatching(/^2026-12-20T09:00:00/),
        source: 'manual',
      },
    ])
    expect(await api.problems([twoSum, cf])).toEqual([
      {
        platform: 'leetcode',
        slug: 'two-sum',
        title: 'Two Sum',
        difficulty: 'Easy',
        rating: null,
        tags: ['Array'],
      },
    ])

    await api.removeSolve(twoSum)
    await api.deleteItem(cf.id)
    await api.removeHandle('leetcode')
    const trimmed = await api.load()
    expect(trimmed.solves).toEqual([])
    expect(trimmed.items.map((item) => item.slug)).toEqual(['two-sum'])
    expect(trimmed.handles).toEqual([])

    await api.deleteList(list.id)
    expect((await api.load()).items).toEqual([])
  })
})

describe('import_cp_lists', () => {
  it('adds lists, problems and solves in one call, merging lists by name', async () => {
    const erin = await signUp('erin')
    const api = amplifyCpApi(erin.client)
    const graphs = await api.createList('Graphs', 0)
    await api.addItem({
      listId: graphs.id,
      platform: 'leetcode',
      slug: 'course-schedule',
      topic: null,
      difficulty: null,
      remarks: '',
      position: 0,
    })
    await api.addSolve({ platform: 'leetcode', slug: 'two-sum' }, '2026-11-01T00:00:00.000Z')

    const result = await api.importLists(
      [
        {
          title: 'graphs',
          items: [
            {
              platform: 'leetcode',
              slug: 'course-schedule',
              topic: 'BFS',
              difficulty: 'Hard',
              remarks: '',
            },
            {
              platform: 'leetcode',
              slug: 'rotting-oranges',
              topic: 'BFS',
              difficulty: 'Medium',
              remarks: '',
            },
          ],
        },
        {
          title: '02. Arrays',
          items: [
            {
              platform: 'leetcode',
              slug: 'two-sum',
              topic: 'Hashing',
              difficulty: null,
              remarks: '',
            },
            { platform: 'codeforces', slug: '4-A', topic: null, difficulty: null, remarks: '' },
          ],
        },
      ],
      [
        { platform: 'leetcode', slug: 'two-sum', solvedAt: '2026-12-01T12:00:00.000Z' },
        { platform: 'codeforces', slug: '4-A', solvedAt: '2026-12-02T12:00:00.000Z' },
      ],
    )

    expect(result).toEqual({ listsCreated: 1, itemsAdded: 3, remarksAdded: 0, solvesAdded: 1 })
    const data = await api.load()
    expect(data.lists.map((list) => [list.title, list.position]).sort()).toEqual([
      ['02. Arrays', 1],
      ['Graphs', 0],
    ])
    const inGraphs = data.items
      .filter((item) => item.listId === graphs.id)
      .sort((a, b) => a.position - b.position)
    // The problem already in the list keeps its place, topic and difficulty; the new one follows.
    expect(inGraphs.map(({ slug, topic, difficulty }) => ({ slug, topic, difficulty }))).toEqual([
      { slug: 'course-schedule', topic: null, difficulty: null },
      { slug: 'rotting-oranges', topic: 'BFS', difficulty: 'Medium' },
    ])
    // A solve that was already recorded keeps its date.
    const twoSum = data.solves.find((solve) => solve.slug === 'two-sum')
    expect(twoSum?.solvedAt).toMatch(/^2026-11-01/)
  })

  it('fills in remarks on listed problems that have none, and keeps the rest', async () => {
    const gina = await signUp('gina')
    const api = amplifyCpApi(gina.client)
    const item = (slug: string, remarks: string) => ({
      platform: 'leetcode' as const,
      slug,
      topic: null,
      difficulty: null,
      remarks,
    })
    await api.importLists(
      [{ title: 'Arrays', items: [item('two-sum', ''), item('lru-cache', '')] }],
      [],
    )
    const lru = (await api.load()).items.find((listed) => listed.slug === 'lru-cache')!
    await api.setRemarks(lru.id, 'Written on the page')

    const result = await api.importLists(
      [
        {
          title: 'arrays',
          items: [
            item('two-sum', 'From the sheet'),
            item('lru-cache', 'Would overwrite'),
            item('maximum-subarray', 'Kadane'),
          ],
        },
      ],
      [],
    )

    expect(result).toEqual({ listsCreated: 0, itemsAdded: 1, remarksAdded: 1, solvesAdded: 0 })
    const remarks = Object.fromEntries(
      (await api.load()).items.map((listed) => [listed.slug, listed.remarks]),
    )
    expect(remarks).toEqual({
      'two-sum': 'From the sheet',
      'lru-cache': 'Written on the page',
      'maximum-subarray': 'Kadane',
    })

    const tooLong = await gina.client
      .from('list_items')
      .update({ remarks: 'x'.repeat(5001) })
      .eq('id', lru.id)
    expect(tooLong.error?.code).toBe('23514')
  })

  it('saves nothing when any part is refused', async () => {
    const fred = await signUp('fred')
    const api = amplifyCpApi(fred.client)

    await expect(
      api.importLists(
        [
          {
            title: 'Fine',
            items: [
              { platform: 'leetcode', slug: 'two-sum', topic: null, difficulty: null, remarks: '' },
            ],
          },
          {
            title: 'Bad',
            items: [
              {
                platform: 'leetcode',
                slug: 'not a slug!',
                topic: null,
                difficulty: null,
                remarks: '',
              },
            ],
          },
        ],
        [],
      ),
    ).rejects.toThrow(/check constraint/)
    expect((await api.load()).lists).toEqual([])
  })

  it('isn’t open to signed-out visitors', async () => {
    const { error } = await anon.rpc('import_cp_lists', { new_lists: [], new_solves: [] })
    expect(error).not.toBeNull()
  })
})

describe('signed out', () => {
  it('can’t read anyone’s handles or lists', async () => {
    for (const table of ['platform_handles', 'lists', 'list_items']) {
      const { error } = await anon.from(table).select('*').limit(1)
      expect({ table, code: error?.code }).toEqual({ table, code: '42501' })
    }
  })
})
