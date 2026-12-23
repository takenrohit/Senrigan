import { HttpError, type PoliteClient } from '../http.ts'
import { HandleNotFound, type Platform, type ProblemDetails, type SolvedProblem } from './types.ts'

const API = 'https://codeforces.com/api'
/** Codeforces allows one call every two seconds. */
export const CODEFORCES_INTERVAL_MS = 2_000
/** A later sync reads this many submissions at a time until it reaches the last one it saw. */
const PAGE = 100
const MAX_PAGES = 20

interface CfProblem {
  contestId?: number
  index: string
  name: string
  rating?: number
  tags?: string[]
}

interface CfSubmission {
  creationTimeSeconds: number
  verdict?: string
  problem: CfProblem
}

interface CfContest {
  id: number
  name: string
  /** BEFORE, CODING, PENDING_SYSTEM_TEST, SYSTEM_TEST or FINISHED. */
  phase: string
  durationSeconds: number
  startTimeSeconds?: number
}

interface CfAnswer<T> {
  status: 'OK' | 'FAILED'
  comment?: string
  result: T
}

/** Gym problems (contest ids from 100000) aren't in the problemset, so they're left out. */
function slugOf(problem: CfProblem): string | null {
  const { contestId, index } = problem
  if (!contestId || contestId >= 100_000 || !/^[A-Z]\d?$/.test(index)) return null
  return `${contestId}-${index}`
}

function detailsOf(problem: CfProblem, slug: string): ProblemDetails {
  return {
    slug,
    title: problem.name,
    difficulty: null,
    rating: problem.rating ?? null,
    // "*special" marks April Fools' and other unusual problems; it isn't a topic.
    tags: (problem.tags ?? []).filter((tag) => !tag.startsWith('*')),
    url: `https://codeforces.com/problemset/problem/${problem.contestId}/${problem.index}`,
  }
}

export function codeforces(client: PoliteClient): Platform {
  async function call<T>(method: string, params: Record<string, string>): Promise<T> {
    const url = `${API}/${method}?${new URLSearchParams(params)}`
    try {
      return ((await client.json(url)) as CfAnswer<T>).result
    } catch (error) {
      // An unknown handle comes back as HTTP 400 with a FAILED status that says so.
      if (error instanceof HttpError && error.status === 400 && /not found/i.test(error.body)) {
        throw new HandleNotFound(`No Codeforces user has the handle ${params.handle}.`)
      }
      throw error
    }
  }

  return {
    id: 'codeforces',
    name: 'Codeforces',

    async fetchSolved(handle, since) {
      // Submissions come newest first. A first sync reads them all in one call.
      const submissions: CfSubmission[] = []
      if (!since) {
        submissions.push(...(await call<CfSubmission[]>('user.status', { handle })))
      } else {
        for (let page = 0; page < MAX_PAGES; page++) {
          const batch = await call<CfSubmission[]>('user.status', {
            handle,
            from: String(page * PAGE + 1),
            count: String(PAGE),
          })
          submissions.push(...batch)
          const oldest = batch.at(-1)
          if (batch.length < PAGE || !oldest || oldest.creationTimeSeconds * 1000 <= +since) break
        }
      }

      const solved = new Map<string, SolvedProblem>()
      for (const submission of submissions) {
        const slug = slugOf(submission.problem)
        const solvedAt = new Date(submission.creationTimeSeconds * 1000)
        if (submission.verdict !== 'OK' || !slug || (since && solvedAt <= since)) continue
        // Later entries are older, so the last one kept is the first accepted.
        solved.set(slug, { slug, solvedAt, details: detailsOf(submission.problem, slug) })
      }
      return [...solved.values()]
    },

    async fetchDetails(slugs) {
      if (slugs.length === 0) return []
      const wanted = new Set(slugs)
      const { problems } = await call<{ problems: CfProblem[] }>('problemset.problems', {})
      return problems.flatMap((problem) => {
        const slug = slugOf(problem)
        return slug && wanted.has(slug) ? [detailsOf(problem, slug)] : []
      })
    },

    async fetchContests() {
      // Every contest Codeforces has run, newest first; only the ones still to come or running count.
      const contests = await call<CfContest[]>('contest.list', { gym: 'false' })
      return contests.flatMap((contest) => {
        if (
          (contest.phase !== 'BEFORE' && contest.phase !== 'CODING') ||
          contest.startTimeSeconds === undefined ||
          !(contest.durationSeconds > 0)
        ) {
          return []
        }
        const startsAt = new Date(contest.startTimeSeconds * 1000)
        return [
          {
            id: String(contest.id),
            title: contest.name.slice(0, 200),
            startsAt,
            endsAt: new Date(+startsAt + contest.durationSeconds * 1000),
            url: `https://codeforces.com/contests/${contest.id}`,
          },
        ]
      })
    },
  }
}
