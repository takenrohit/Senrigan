import type { PoliteClient } from '../http.ts'
import { HandleNotFound, type Platform, type ProblemDetails } from './types.ts'

const GRAPHQL = 'https://leetcode.com/graphql'
/** LeetCode publishes no limit; one request a second keeps the sync gentle. */
export const LEETCODE_INTERVAL_MS = 1_000
/** LeetCode shows anyone only a user's 20 most recent accepted submissions. */
const RECENT_LIMIT = 20
/** Problems looked up per request, each under its own alias. */
const DETAILS_BATCH = 20

interface Answer<T> {
  data?: T
  errors?: { message: string }[]
}

interface Question {
  titleSlug: string
  title: string
  difficulty: string
  topicTags: { name: string }[]
}

function difficultyOf(value: string): ProblemDetails['difficulty'] {
  return value === 'Easy' || value === 'Medium' || value === 'Hard' ? value : null
}

export function leetcode(client: PoliteClient): Platform {
  async function query<T>(text: string, variables: Record<string, string>): Promise<Answer<T>> {
    return (await client.json(GRAPHQL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', referer: 'https://leetcode.com/' },
      body: JSON.stringify({ query: text, variables }),
    })) as Answer<T>
  }

  return {
    id: 'leetcode',
    name: 'LeetCode',

    async fetchSolved(handle, since) {
      const answer = await query<{
        matchedUser: { username: string } | null
        recentAcSubmissionList: { titleSlug: string; timestamp: string }[] | null
      }>(
        `query solved($handle: String!) {
          matchedUser(username: $handle) { username }
          recentAcSubmissionList(username: $handle, limit: ${RECENT_LIMIT}) { titleSlug timestamp }
        }`,
        { handle },
      )
      if (!answer.data?.matchedUser) {
        throw new HandleNotFound(`No LeetCode user has the username ${handle}.`)
      }

      // Newest first, so the last one kept for a problem is its earliest accepted submission here.
      const solved = new Map<string, Date>()
      for (const { titleSlug, timestamp } of answer.data.recentAcSubmissionList ?? []) {
        const solvedAt = new Date(Number(timestamp) * 1000)
        if (!Number.isNaN(+solvedAt) && (!since || solvedAt > since))
          solved.set(titleSlug, solvedAt)
      }
      return [...solved].map(([slug, solvedAt]) => ({ slug, solvedAt }))
    },

    async fetchDetails(slugs) {
      const details: ProblemDetails[] = []
      for (let start = 0; start < slugs.length; start += DETAILS_BATCH) {
        const batch = slugs.slice(start, start + DETAILS_BATCH)
        // Slugs go in as variables, never into the query text.
        const variables = Object.fromEntries(batch.map((slug, i) => [`s${i}`, slug]))
        const text = `query details(${batch.map((_, i) => `$s${i}: String!`).join(', ')}) {
          ${batch
            .map(
              (_, i) =>
                `q${i}: question(titleSlug: $s${i}) { titleSlug title difficulty topicTags { name } }`,
            )
            .join('\n')}
        }`
        const answer = await query<Record<string, Question | null>>(text, variables)
        for (const question of Object.values(answer.data ?? {})) {
          if (!question) continue
          details.push({
            slug: question.titleSlug,
            title: question.title,
            difficulty: difficultyOf(question.difficulty),
            rating: null,
            tags: question.topicTags.map((tag) => tag.name),
            url: `https://leetcode.com/problems/${question.titleSlug}/`,
          })
        }
      }
      return details
    },

    async fetchContests() {
      const answer = await query<{
        upcomingContests: {
          title: string
          titleSlug: string
          startTime: number
          duration: number
        }[]
      }>('query contests { upcomingContests { title titleSlug startTime duration } }', {})
      if (!answer.data) throw new Error('LeetCode sent no contest list.')
      return answer.data.upcomingContests.flatMap((contest) => {
        if (!/^[a-z0-9-]{1,100}$/.test(contest.titleSlug) || !(contest.duration > 0)) return []
        const startsAt = new Date(contest.startTime * 1000)
        return [
          {
            id: contest.titleSlug,
            title: contest.title.slice(0, 200),
            startsAt,
            endsAt: new Date(+startsAt + contest.duration * 1000),
            url: `https://leetcode.com/contest/${contest.titleSlug}/`,
          },
        ]
      })
    },
  }
}
