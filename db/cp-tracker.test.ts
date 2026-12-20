/**
 * Row-level security tests for the CP tracker tables, against the local
 * backend. Start it with `aws amplifygen3 local run`, then `npm run test:db`.
 */
import { createClient, type BackendClient } from '@aws-amplifygen3/backend-client-js'
import { beforeAll, describe, expect, it } from 'vitest'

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
      .insert({ platform: 'codechef', handle: 'robert"); drop table' })
    expect(error?.code).toBe('23514')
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

describe('signed out', () => {
  it('can’t read anyone’s handles or lists', async () => {
    for (const table of ['platform_handles', 'lists', 'list_items']) {
      const { error } = await anon.from(table).select('*').limit(1)
      expect({ table, code: error?.code }).toEqual({ table, code: '42501' })
    }
  })
})
