import type { BackendClient } from '@aws-amplifygen3/backend-client-js'
import { HttpError } from './http.ts'
import {
  HandleNotFound,
  type Platform,
  type PlatformId,
  type ProblemDetails,
  type SolvedProblem,
} from './platforms/types.ts'

export type Platforms = Record<PlatformId, Platform>

export interface SyncOptions {
  now?: () => Date
  /** Handles synced per run. Codeforces' two-second spacing keeps a run of 40 well inside the timeout. */
  maxJobs?: number
  /** How long a run holds its jobs. Longer than the function's timeout, so runs never overlap. */
  leaseSeconds?: number
  /** Problems from users' lists whose details are looked up per run: 15 LeetCode requests at most. */
  maxLookups?: number
  log?: (event: Record<string, unknown>) => void
}

export interface SyncSummary {
  synced: number
  failed: number
  solvesFound: number
  problemsCached: number
  /** Upcoming and running contests saved, across platforms. */
  contestsSaved: number
}

interface Job {
  user_id: string
  platform: PlatformId
  handle: string
  cursor_at: string | null
}

const HOUR = 60 * 60 * 1000
/**
 * The schedule runs every three hours. A synced handle is due again a little
 * sooner than that, so the next run picks it up rather than the one after.
 */
export const SYNC_AGAIN_AFTER_MS = 3 * HOUR - 15 * 60 * 1000
const WRITE_BATCH = 500

/** After a failure, wait 15 minutes, then 30, 60… up to 12 hours. An unknown handle waits a day. */
export function retryDelayMs(failures: number, error: unknown): number {
  if (error instanceof HandleNotFound) return 24 * HOUR
  return Math.min(15 * 60 * 1000 * 2 ** Math.max(0, failures - 1), 12 * HOUR)
}

/** The message a user sees for a failed sync of their handle. */
export function describeFailure(platform: Platform, error: unknown): string {
  if (error instanceof HandleNotFound) return error.message
  if (error instanceof HttpError) {
    if (error.status === 0) return `Couldn’t reach ${platform.name}. Trying again soon.`
    if (error.status === 429) return `${platform.name} asked to slow down. Trying again soon.`
    return `${platform.name} answered with an error (HTTP ${error.status}). Trying again soon.`
  }
  return `Something went wrong reading ${platform.name}. Trying again soon.`
}

function check<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message)
  return data as T
}

async function inBatches<T>(rows: T[], write: (batch: T[]) => PromiseLike<unknown>) {
  for (let i = 0; i < rows.length; i += WRITE_BATCH) await write(rows.slice(i, i + WRITE_BATCH))
}

export async function runSync(
  db: BackendClient,
  platforms: Platforms,
  {
    now = () => new Date(),
    maxJobs = 40,
    leaseSeconds = 600,
    maxLookups = 300,
    log = () => {},
  }: SyncOptions = {},
): Promise<SyncSummary> {
  const summary: SyncSummary = {
    synced: 0,
    failed: 0,
    solvesFound: 0,
    problemsCached: 0,
    contestsSaved: 0,
  }

  async function cache(platform: PlatformId, details: ProblemDetails[]) {
    const fetchedAt = now().toISOString()
    await inBatches(details, async (batch) =>
      check(
        await db.from('problem_cache').upsert(
          batch.map((problem) => ({ platform, ...problem, fetched_at: fetchedAt })),
          { onConflict: 'platform,slug' },
        ),
      ),
    )
    summary.problemsCached += details.length
  }

  /** Details for solved problems the cache doesn't have, from the solves or a lookup. */
  async function cacheSolved(platform: Platform, solved: SolvedProblem[]) {
    if (solved.length === 0) return
    const known = new Set<string>()
    for (let i = 0; i < solved.length; i += 100) {
      const slugs = solved.slice(i, i + 100).map((solve) => solve.slug)
      const rows = check(
        await db.from('problem_cache').select('slug').eq('platform', platform.id).in('slug', slugs),
      ) as { slug: string }[]
      for (const row of rows) known.add(row.slug)
    }
    const fresh = solved.filter((solve) => !known.has(solve.slug))
    const sent = fresh.flatMap((solve) => (solve.details ? [solve.details] : []))
    const missing = fresh.filter((solve) => !solve.details).map((solve) => solve.slug)
    await cache(platform.id, [...sent, ...(await platform.fetchDetails(missing))])
  }

  async function syncOne(job: Job) {
    const platform = platforms[job.platform]
    const key = { user_id: job.user_id, platform: job.platform }
    try {
      const solved = await platform.fetchSolved(
        job.handle,
        job.cursor_at ? new Date(job.cursor_at) : null,
      )
      await inBatches(solved, async (batch) =>
        check(
          await db.from('solves').upsert(
            batch.map((solve) => ({
              ...key,
              slug: solve.slug,
              solved_at: solve.solvedAt.toISOString(),
              source: 'sync',
            })),
            // A problem already ticked off, by hand or by an earlier sync, keeps its row.
            { onConflict: 'user_id,platform,slug', ignoreDuplicates: true },
          ),
        ),
      )
      await cacheSolved(platform, solved)

      const newest = solved.reduce<number | null>(
        (max, solve) => Math.max(max ?? 0, +solve.solvedAt),
        job.cursor_at ? +new Date(job.cursor_at) : null,
      )
      const finished = now()
      check(
        await db
          .from('sync_state')
          .update({
            handle: job.handle,
            synced_at: finished.toISOString(),
            due_at: new Date(+finished + SYNC_AGAIN_AFTER_MS).toISOString(),
            cursor_at: newest === null ? null : new Date(newest).toISOString(),
            failures: 0,
            last_error: null,
            locked_until: null,
          })
          .match(key),
      )
      summary.synced++
      summary.solvesFound += solved.length
      log({ event: 'synced', platform: job.platform, solves: solved.length })
    } catch (error) {
      summary.failed++
      const rows = check(await db.from('sync_state').select('failures').match(key)) as {
        failures: number
      }[]
      const failures = (rows[0]?.failures ?? 0) + 1
      check(
        await db
          .from('sync_state')
          .update({
            handle: job.handle,
            due_at: new Date(+now() + retryDelayMs(failures, error)).toISOString(),
            failures,
            last_error: describeFailure(platform, error).slice(0, 500),
            locked_until: null,
          })
          .match(key),
      )
      log({
        event: 'failed',
        platform: job.platform,
        failures,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  // Contests first: one request per platform, and still saved if the handles take the whole run.
  for (const platform of Object.values(platforms)) {
    try {
      const contests = await platform.fetchContests()
      // Only after a successful read, so a failed one never wipes the platform's contests.
      check(
        await db.rpc('save_contests', {
          source: platform.id,
          upcoming: contests.map((contest) => ({
            id: contest.id,
            title: contest.title,
            starts_at: contest.startsAt.toISOString(),
            ends_at: contest.endsAt.toISOString(),
            url: contest.url,
          })),
        }),
      )
      summary.contestsSaved += contests.length
    } catch (error) {
      log({
        event: 'contests-failed',
        platform: platform.id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  const jobs = check(
    await db.rpc('claim_sync_jobs', { max_jobs: maxJobs, lease_seconds: leaseSeconds }),
  ) as Job[]
  for (const job of jobs) await syncOne(job)

  // Then details for problems people have added to lists but nobody has solved through a sync.
  const uncached = check(await db.rpc('uncached_problems', { max_rows: maxLookups })) as {
    platform: PlatformId
    slug: string
  }[]
  for (const platform of Object.values(platforms)) {
    const slugs = uncached.filter((row) => row.platform === platform.id).map((row) => row.slug)
    if (slugs.length === 0) continue
    try {
      await cache(platform.id, await platform.fetchDetails(slugs))
    } catch (error) {
      log({
        event: 'lookup-failed',
        platform: platform.id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return summary
}
