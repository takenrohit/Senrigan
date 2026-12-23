import { describe, expect, it } from 'vitest'
import { politeClient } from '../http.ts'
import { codeforces } from './codeforces.ts'
import { HandleNotFound } from './types.ts'

const seconds = (iso: string) => Date.parse(iso) / 1000

/** A `user.status` submission, shaped like Codeforces' answer. */
function submission(contestId: number, index: string, verdict: string, at: string) {
  return {
    id: Math.round(seconds(at)),
    contestId,
    creationTimeSeconds: seconds(at),
    problem: {
      contestId,
      index,
      name: `Problem ${contestId}${index}`,
      type: 'PROGRAMMING',
      rating: 800,
      tags: ['*special', 'math'],
    },
    verdict,
  }
}

/** Answers each request from `answers` by method name, and records the URLs asked for. */
function fakeCodeforces(answers: Record<string, (params: URLSearchParams) => Response>) {
  const asked: URL[] = []
  const client = politeClient(
    async (url) => {
      const parsed = new URL(url)
      asked.push(parsed)
      const method = parsed.pathname.split('/').at(-1)!
      return answers[method]!(parsed.searchParams)
    },
    2_000,
    async () => {},
  )
  return { platform: codeforces(client), asked }
}

const ok = (result: unknown) => new Response(JSON.stringify({ status: 'OK', result }))

describe('codeforces', () => {
  it('reads every accepted problem on the first sync, with its first accepted time', async () => {
    const { platform, asked } = fakeCodeforces({
      'user.status': () =>
        ok([
          submission(1950, 'A', 'OK', '2026-12-10T10:00:00Z'),
          submission(1950, 'B', 'WRONG_ANSWER', '2026-12-09T10:00:00Z'),
          submission(1950, 'A', 'OK', '2026-12-01T10:00:00Z'),
          // A gym problem isn't in the problemset, so it's skipped.
          submission(104_000, 'A', 'OK', '2026-11-01T10:00:00Z'),
        ]),
    })

    const solved = await platform.fetchSolved('rohit_cf', null)

    expect(asked[0]?.searchParams.has('count')).toBe(false)
    expect(solved).toEqual([
      {
        slug: '1950-A',
        solvedAt: new Date('2026-12-01T10:00:00Z'),
        details: {
          slug: '1950-A',
          title: 'Problem 1950A',
          difficulty: null,
          rating: 800,
          tags: ['math'],
          url: 'https://codeforces.com/problemset/problem/1950/A',
        },
      },
    ])
  })

  it('reads only newer submissions after that, a page at a time', async () => {
    const newer = Array.from({ length: 100 }, (_, i) =>
      submission(2000 + i, 'A', 'OK', new Date(Date.UTC(2026, 11, 20, 0, 100 - i)).toISOString()),
    )
    const { platform, asked } = fakeCodeforces({
      'user.status': (params) =>
        ok(
          params.get('from') === '1'
            ? newer
            : [
                submission(1999, 'C', 'OK', '2026-12-19T12:00:00Z'),
                submission(1900, 'A', 'OK', '2026-12-01T00:00:00Z'),
              ],
        ),
    })

    const solved = await platform.fetchSolved('rohit_cf', new Date('2026-12-10T00:00:00Z'))

    expect(asked.map((url) => url.searchParams.get('from'))).toEqual(['1', '101'])
    expect(solved).toHaveLength(101)
    expect(solved.map((solve) => solve.slug)).toContain('1999-C')
    expect(solved.map((solve) => solve.slug)).not.toContain('1900-A')
  })

  it('reports a handle Codeforces doesn’t know', async () => {
    const { platform } = fakeCodeforces({
      'user.status': () =>
        new Response(
          JSON.stringify({
            status: 'FAILED',
            comment: 'handle: User with handle nobody not found',
          }),
          { status: 400 },
        ),
    })
    await expect(platform.fetchSolved('nobody', null)).rejects.toBeInstanceOf(HandleNotFound)
  })

  it('reads contests that are coming up or running', async () => {
    const contest = (id: number, phase: string, start: string, minutes = 120) => ({
      id,
      name: `Codeforces Round ${id} (Div. 2)`,
      type: 'CF',
      phase,
      frozen: false,
      durationSeconds: minutes * 60,
      startTimeSeconds: seconds(start),
      relativeTimeSeconds: 0,
    })
    const { platform, asked } = fakeCodeforces({
      'contest.list': () =>
        ok([
          contest(2307, 'BEFORE', '2027-01-04T14:35:00Z'),
          contest(2306, 'CODING', '2026-12-23T14:35:00Z', 180),
          contest(2302, 'FINISHED', '2026-12-20T14:35:00Z'),
          contest(2301, 'SYSTEM_TEST', '2026-12-22T14:35:00Z'),
        ]),
    })

    const contests = await platform.fetchContests()

    expect(asked[0]?.searchParams.get('gym')).toBe('false')
    expect(contests).toEqual([
      {
        id: '2307',
        title: 'Codeforces Round 2307 (Div. 2)',
        startsAt: new Date('2027-01-04T14:35:00Z'),
        endsAt: new Date('2027-01-04T16:35:00Z'),
        url: 'https://codeforces.com/contests/2307',
      },
      {
        id: '2306',
        title: 'Codeforces Round 2306 (Div. 2)',
        startsAt: new Date('2026-12-23T14:35:00Z'),
        endsAt: new Date('2026-12-23T17:35:00Z'),
        url: 'https://codeforces.com/contests/2306',
      },
    ])
  })

  it('looks up problems in the problemset', async () => {
    const { platform } = fakeCodeforces({
      'problemset.problems': () =>
        ok({
          problems: [
            { contestId: 4, index: 'A', name: 'Watermelon', rating: 800, tags: ['math'] },
            { contestId: 1, index: 'A', name: 'Theatre Square', rating: 1000, tags: ['math'] },
          ],
          problemStatistics: [],
        }),
    })

    expect(await platform.fetchDetails(['4-A', '9999-Z'])).toEqual([
      {
        slug: '4-A',
        title: 'Watermelon',
        difficulty: null,
        rating: 800,
        tags: ['math'],
        url: 'https://codeforces.com/problemset/problem/4/A',
      },
    ])
  })
})
