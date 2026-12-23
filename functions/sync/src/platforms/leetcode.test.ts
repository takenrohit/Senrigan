import { describe, expect, it } from 'vitest'
import { politeClient } from '../http.ts'
import { leetcode } from './leetcode.ts'
import { HandleNotFound } from './types.ts'

interface Sent {
  query: string
  variables: Record<string, string>
}

/** Answers every GraphQL request with `answer(sent)`, and records what was sent. */
function fakeLeetcode(answer: (sent: Sent) => unknown) {
  const sent: Sent[] = []
  const client = politeClient(
    async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as Sent
      sent.push(body)
      return new Response(JSON.stringify(answer(body)))
    },
    1_000,
    async () => {},
  )
  return { platform: leetcode(client), sent }
}

const at = (iso: string) => String(Date.parse(iso) / 1000)

describe('leetcode', () => {
  it('reads recent accepted submissions, newer than the last sync', async () => {
    const { platform, sent } = fakeLeetcode(() => ({
      data: {
        matchedUser: { username: 'rohit_k' },
        recentAcSubmissionList: [
          { titleSlug: 'two-sum', timestamp: at('2026-12-20T08:00:00Z') },
          { titleSlug: 'lru-cache', timestamp: at('2026-12-19T08:00:00Z') },
          { titleSlug: 'two-sum', timestamp: at('2026-12-18T08:00:00Z') },
          { titleSlug: 'old-one', timestamp: at('2026-12-01T08:00:00Z') },
        ],
      },
    }))

    const solved = await platform.fetchSolved('rohit_k', new Date('2026-12-10T00:00:00Z'))

    expect(sent[0]?.variables).toEqual({ handle: 'rohit_k' })
    expect(solved).toEqual([
      { slug: 'two-sum', solvedAt: new Date('2026-12-18T08:00:00Z') },
      { slug: 'lru-cache', solvedAt: new Date('2026-12-19T08:00:00Z') },
    ])
  })

  it('reports a username LeetCode doesn’t know', async () => {
    const { platform } = fakeLeetcode(() => ({
      errors: [{ message: 'That user does not exist.' }],
      data: { matchedUser: null, recentAcSubmissionList: [] },
    }))
    await expect(platform.fetchSolved('nobody', null)).rejects.toBeInstanceOf(HandleNotFound)
  })

  it('reads upcoming contests', async () => {
    const { platform, sent } = fakeLeetcode(() => ({
      data: {
        upcomingContests: [
          {
            title: 'Weekly Contest 534',
            titleSlug: 'weekly-contest-534',
            startTime: Date.parse('2026-12-27T02:30:00Z') / 1000,
            duration: 5400,
          },
          {
            title: 'Biweekly Contest 172',
            titleSlug: 'biweekly-contest-172',
            startTime: Date.parse('2026-12-26T14:30:00Z') / 1000,
            duration: 5400,
          },
        ],
      },
    }))

    const contests = await platform.fetchContests()

    expect(sent[0]?.query).toContain('upcomingContests')
    expect(contests[0]).toEqual({
      id: 'weekly-contest-534',
      title: 'Weekly Contest 534',
      startsAt: new Date('2026-12-27T02:30:00Z'),
      endsAt: new Date('2026-12-27T04:00:00Z'),
      url: 'https://leetcode.com/contest/weekly-contest-534/',
    })
    expect(contests.map((contest) => contest.id)).toEqual([
      'weekly-contest-534',
      'biweekly-contest-172',
    ])
  })

  it('fails rather than reporting no contests when LeetCode sends nothing', async () => {
    const { platform } = fakeLeetcode(() => ({ errors: [{ message: 'Too many requests' }] }))
    await expect(platform.fetchContests()).rejects.toThrow('LeetCode sent no contest list.')
  })

  it('looks problems up in batches, passing slugs as variables', async () => {
    const slugs = Array.from({ length: 21 }, (_, i) => `problem-${i}`)
    const { platform, sent } = fakeLeetcode(({ variables }) => ({
      data: Object.fromEntries(
        Object.entries(variables).map(([name, slug], i) => [
          `q${i}`,
          slug === 'problem-3'
            ? null
            : {
                titleSlug: slug,
                title: `Problem ${name}`,
                difficulty: 'Medium',
                topicTags: [{ name: 'Graph' }],
              },
        ]),
      ),
    }))

    const details = await platform.fetchDetails(slugs)

    expect(sent.map((request) => Object.keys(request.variables).length)).toEqual([20, 1])
    expect(sent[0]?.query).not.toContain('problem-0')
    expect(details).toHaveLength(20)
    expect(details[0]).toEqual({
      slug: 'problem-0',
      title: 'Problem s0',
      difficulty: 'Medium',
      rating: null,
      tags: ['Graph'],
      url: 'https://leetcode.com/problems/problem-0/',
    })
  })
})
