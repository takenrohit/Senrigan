export type PlatformId = 'leetcode' | 'codeforces'

/** Public details of a problem, as the `problem_cache` table stores them. */
export interface ProblemDetails {
  slug: string
  title: string
  difficulty: 'Easy' | 'Medium' | 'Hard' | null
  rating: number | null
  tags: string[]
  url: string
}

export interface SolvedProblem {
  slug: string
  /** When it was first accepted, as far as the platform shows. */
  solvedAt: Date
  /** Present when the platform sent them along with the solve. */
  details?: ProblemDetails
}

/** A contest that hasn't finished, as the `contests` table stores it. */
export interface ContestDetails {
  /** Codeforces: the contest id. LeetCode: the contest's slug. */
  id: string
  title: string
  startsAt: Date
  endsAt: Date
  url: string
}

export interface Platform {
  id: PlatformId
  name: string
  /** Problems the handle has solved, accepted after `since` (or ever, when null). */
  fetchSolved(handle: string, since: Date | null): Promise<SolvedProblem[]>
  /** Details for the given problems. Ones the platform doesn't know are left out. */
  fetchDetails(slugs: string[]): Promise<ProblemDetails[]>
  /** Contests that are coming up or running now. */
  fetchContests(): Promise<ContestDetails[]>
}

/** The platform has no user with this handle. */
export class HandleNotFound extends Error {}
