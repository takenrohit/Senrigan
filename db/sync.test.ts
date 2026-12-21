/**
 * The sync job against the local backend, with fake platforms in place of
 * LeetCode and Codeforces. Start it with `aws amplifygen3 local run`, then
 * `npm run test:db`.
 */
import { createClient, type BackendClient } from '@aws-amplifygen3/backend-client-js'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  HandleNotFound,
  type Platform,
  type PlatformId,
  type ProblemDetails,
  type SolvedProblem,
} from '../functions/sync/src/platforms/types.ts'
import { runSync, type Platforms } from '../functions/sync/src/worker.ts'

const URL = process.env.AMPLIFY_BACKEND_URL ?? 'http://localhost:3001'
const KEY = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? 'hpk_v1.local'
process.env.AWS_REGION ??= 'us-east-1'

const memory = { auth: { authMode: 'token', sessionStore: 'memory', crossTabSync: false } } as const
const service = createClient(URL, {
  awsCredentialsProvider: async () => ({ accessKeyId: 'local', secretAccessKey: 'local' }),
})

async function signUp(name: string): Promise<BackendClient> {
  const client = createClient(URL, KEY, memory)
  const { error } = await client.auth.signUp.email({
    email: `${name}-${crypto.randomUUID()}@example.com`,
    password: 'a long test password',
  })
  if (error) throw new Error(`sign-up failed: ${error.code}`)
  return client
}

// Problem slugs unique to this run, since the problem cache is shared.
const run = crypto.randomUUID().slice(0, 8)
const lc = (name: string) => `sync-${run}-${name}`
const cfSlug = `${Date.now() % 1_000_000}-A`

function details(slug: string, title: string): ProblemDetails {
  return {
    slug,
    title,
    difficulty: 'Medium',
    rating: null,
    tags: ['Graph'],
    url: 'https://x.test/',
  }
}

/** A platform that knows `solves` by handle and `known` problems, and counts calls. */
function fakePlatform(
  id: PlatformId,
  solves: Record<string, SolvedProblem[]>,
  known: ProblemDetails[],
) {
  const asked: string[] = []
  const platform: Platform = {
    id,
    name: id,
    async fetchSolved(handle, since) {
      asked.push(handle)
      if (handle.startsWith('missing')) throw new HandleNotFound(`No ${id} user ${handle}.`)
      return (solves[handle] ?? []).filter((solve) => !since || solve.solvedAt > since)
    },
    async fetchDetails(slugs) {
      return known.filter((problem) => slugs.includes(problem.slug))
    },
  }
  return { platform, asked }
}

const leetcode = fakePlatform(
  'leetcode',
  {
    [`dana_${run}`]: [
      { slug: lc('course-schedule'), solvedAt: new Date('2026-12-19T08:00:00Z') },
      { slug: lc('two-sum'), solvedAt: new Date('2026-12-18T08:00:00Z') },
    ],
  },
  [
    details(lc('course-schedule'), 'Course Schedule'),
    details(lc('two-sum'), 'Two Sum'),
    details(lc('in-a-list'), 'In A List'),
  ],
)
const codeforces = fakePlatform(
  'codeforces',
  {
    [`dana_${run}`]: [
      {
        slug: cfSlug,
        solvedAt: new Date('2026-12-17T08:00:00Z'),
        details: details(cfSlug, 'Sent With The Solve'),
      },
    ],
  },
  [],
)
const platforms: Platforms = { leetcode: leetcode.platform, codeforces: codeforces.platform }
// Other tests' users have handles too, so a run here claims every due job.
const sync = () => runSync(service, platforms, { maxJobs: 1000 })

let dana: BackendClient

beforeAll(async () => {
  dana = await signUp('dana')
  await dana
    .from('platform_handles')
    .insert([
      { platform: 'leetcode', handle: `dana_${run}` },
      { platform: 'codeforces', handle: `dana_${run}` },
      { platform: 'codechef', handle: `dana_${run}` },
    ])
    .throwOnError()
  const list = await dana
    .from('lists')
    .insert({ title: 'Graphs' })
    .select('id')
    .single()
    .throwOnError()
  await dana
    .from('list_items')
    .insert({ list_id: list.data!.id, platform: 'leetcode', slug: lc('in-a-list') })
    .throwOnError()
  // Ticked off by hand before the first sync.
  await dana
    .from('solves')
    .insert({ platform: 'leetcode', slug: lc('two-sum'), solved_at: '2026-12-01T00:00:00Z' })
    .throwOnError()
})

describe('runSync', () => {
  it('saves new solves, keeps hand-ticked ones, and fills the problem cache', async () => {
    const summary = await sync()
    expect(summary.synced).toBeGreaterThanOrEqual(2)

    const solves = (await dana.from('solves').select('platform, slug, source').throwOnError()).data!
    expect(solves).toHaveLength(3)
    expect(solves).toEqual(
      expect.arrayContaining([
        { platform: 'codeforces', slug: cfSlug, source: 'sync' },
        { platform: 'leetcode', slug: lc('course-schedule'), source: 'sync' },
        { platform: 'leetcode', slug: lc('two-sum'), source: 'manual' },
      ]),
    )

    const cached = (
      await dana
        .from('problem_cache')
        .select('slug, title')
        .in('slug', [lc('course-schedule'), lc('two-sum'), lc('in-a-list'), cfSlug])
        .throwOnError()
    ).data!
    expect(cached.map((row) => row.title).sort()).toEqual([
      'Course Schedule',
      'In A List',
      'Sent With The Solve',
      'Two Sum',
    ])
  })

  it('records each handle’s sync where its owner can read it', async () => {
    const states = (
      await dana
        .from('sync_state')
        .select('platform, handle, synced_at, last_error')
        .order('platform')
    ).data!
    // CodeChef has no API, so it has no sync state.
    expect(states.map((state) => state.platform)).toEqual(['codeforces', 'leetcode'])
    for (const state of states) {
      expect(state.handle).toBe(`dana_${run}`)
      expect(state.synced_at).not.toBeNull()
      expect(state.last_error).toBeNull()
    }

    const bob = await signUp('bob')
    expect((await bob.from('sync_state').select('platform')).data).toEqual([])
  })

  it('leaves a handle alone until it’s due again', async () => {
    const before = leetcode.asked.length
    await sync()
    expect(leetcode.asked.slice(before)).not.toContain(`dana_${run}`)
  })

  it('syncs a changed handle at once, and backs off when the platform doesn’t know it', async () => {
    await dana
      .from('platform_handles')
      .update({ handle: `missing_${run}` })
      .eq('platform', 'leetcode')
      .throwOnError()

    const started = Date.now()
    await sync()

    expect(leetcode.asked).toContain(`missing_${run}`)
    const state = (
      await dana
        .from('sync_state')
        .select('handle, last_error, failures, due_at')
        .eq('platform', 'leetcode')
        .single()
        .throwOnError()
    ).data!
    expect(state).toMatchObject({
      handle: `missing_${run}`,
      last_error: `No leetcode user missing_${run}.`,
      failures: 1,
    })
    expect(Date.parse(state.due_at) - started).toBeGreaterThan(23 * 60 * 60 * 1000)
  })

  it('keeps users away from the job’s functions and state', async () => {
    const claim = await dana.rpc('claim_sync_jobs', { max_jobs: 1, lease_seconds: 1 })
    expect(claim.error).not.toBeNull()
    const lookup = await dana.rpc('uncached_problems', { max_rows: 1 })
    expect(lookup.error).not.toBeNull()
    const write = await dana
      .from('sync_state')
      .update({ due_at: new Date().toISOString() })
      .eq('platform', 'leetcode')
    expect(write.error?.code).toBe('42501')
  })
})
