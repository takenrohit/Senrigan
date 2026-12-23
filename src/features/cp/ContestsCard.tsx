import { CalendarPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  describeTiming,
  formatStart,
  icsHref,
  timingOf,
  type ContestTiming,
} from '../../data/cp/contests.ts'
import type { Contest, CpApi } from '../../data/cp/cpApi.ts'
import { platformNames, platforms, type Platform } from '../../data/cp/problems.ts'
import { formatMinutes, plural } from '../../lib/format.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { ProgressRing } from '../../ui/ProgressRing.tsx'
import { Segmented } from '../../ui/Segmented.tsx'
import styles from './ContestsCard.module.css'

type Filter = 'all' | Platform
type Loaded =
  { status: 'loading' } | { status: 'ready'; contests: Contest[] } | { status: 'unavailable' }

const PREVIEW = 6
const TICK_MS = 15_000

const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  ...platforms.map((platform) => ({ value: platform, label: platformNames[platform] })),
]

const marks: Record<Platform, string> = { leetcode: 'LC', codeforces: 'CF' }

/** Upcoming and running LeetCode and Codeforces contests, with a countdown to each. */
export function ContestsCard({ api }: { api: Pick<CpApi, 'contests'> }) {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' })
  const [filter, setFilter] = useState<Filter>('all')
  const [expanded, setExpanded] = useState(false)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    let current = true
    api
      .contests()
      .then((contests) => current && setLoaded({ status: 'ready', contests }))
      .catch(() => current && setLoaded({ status: 'unavailable' }))
    return () => {
      current = false
    }
  }, [api])

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS)
    return () => clearInterval(timer)
  }, [])

  const shown =
    loaded.status === 'ready'
      ? loaded.contests.flatMap((contest) => {
          const timing = timingOf(contest, now)
          return timing && (filter === 'all' || contest.platform === filter)
            ? [{ contest, timing }]
            : []
        })
      : []
  const visible = expanded ? shown : shown.slice(0, PREVIEW)

  return (
    <Card
      title="Upcoming contests"
      actions={
        loaded.status === 'ready' &&
        loaded.contests.length > 0 && (
          <Segmented<Filter>
            label="Show contests from"
            value={filter}
            options={filters}
            onChange={setFilter}
          />
        )
      }
    >
      {loaded.status === 'loading' && <output className={styles.note}>Loading contests…</output>}
      {loaded.status === 'unavailable' && (
        <p className={styles.note}>Couldn’t load contests. Reload the page to try again.</p>
      )}
      {loaded.status === 'ready' && shown.length === 0 && (
        <p className={styles.note}>
          {loaded.contests.length === 0
            ? 'No upcoming contests yet. The sync job adds them every few hours.'
            : `No upcoming ${filter === 'all' ? '' : `${platformNames[filter]} `}contests.`}
        </p>
      )}
      {visible.length > 0 && (
        <ul className={styles.contests} aria-label="Contests">
          {visible.map(({ contest, timing }) => (
            <ContestRow
              key={`${contest.platform}:${contest.id}`}
              contest={contest}
              timing={timing}
            />
          ))}
        </ul>
      )}
      {shown.length > PREVIEW && (
        <div>
          <Button size="sm" variant="ghost" onClick={() => setExpanded((value) => !value)}>
            {expanded ? 'Show fewer' : `Show all ${plural(shown.length, 'contest')}`}
          </Button>
        </div>
      )}
    </Card>
  )
}

function ContestRow({ contest, timing }: { contest: Contest; timing: ContestTiming }) {
  const minutes = Math.round((Date.parse(contest.endsAt) - Date.parse(contest.startsAt)) / 60_000)

  return (
    <li className={styles.contest} data-urgency={timing.urgency}>
      {/* The countdown text says the same; the ring is there to glance at. */}
      <span className={styles.timer} aria-hidden="true">
        <ProgressRing value={timing.progress} size={22} stroke={2.5} />
        {timing.urgency === 'live' && <span className={styles.pulse} />}
      </span>
      <span className={styles.main}>
        <a className={styles.title} href={contest.url} target="_blank" rel="noreferrer">
          {contest.title}
        </a>
        <span className={styles.when}>
          <abbr className={styles.platform} title={platformNames[contest.platform]}>
            {marks[contest.platform]}
          </abbr>
          <time dateTime={contest.startsAt}>{formatStart(contest)}</time>
          <span>{formatMinutes(minutes)}</span>
        </span>
      </span>
      <span className={styles.countdown}>{describeTiming(timing)}</span>
      <a
        className={styles.calendar}
        href={icsHref(contest)}
        download={`${contest.platform}-${contest.id}.ics`}
        aria-label={`Add “${contest.title}” to your calendar`}
        title="Add to calendar, with a reminder 15 minutes before"
      >
        <CalendarPlus size={14} aria-hidden="true" />
      </a>
    </li>
  )
}
